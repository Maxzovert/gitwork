import type {
  Coupon,
  DiscountType,
  Offer,
  OfferScope,
} from "@prisma/client";

import {
  type BillingCurrency,
  formatMoney,
} from "@/lib/billing-currency";
import { db } from "@/server/db";

export type DiscountSource =
  | { kind: "offer"; id: string; title: string; badgeLabel: string | null }
  | { kind: "coupon"; id: string; code: string; description: string | null };

export type PricedDiscount = {
  originalAmountMinor: number;
  discountMinor: number;
  amountMinor: number;
  label: string;
  source: DiscountSource | null;
};

type DiscountRule = {
  id: string;
  discountType: DiscountType;
  discountValue: number;
  fixedCurrency: string | null;
  scope: OfferScope;
  productIds: string[];
  priority?: number;
};

function inWindow(startsAt: Date | null, endsAt: Date | null, now: Date) {
  if (startsAt && startsAt.getTime() > now.getTime()) return false;
  if (endsAt && endsAt.getTime() < now.getTime()) return false;
  return true;
}

function appliesToProduct(
  scope: OfferScope,
  productIds: string[],
  kind: "plan" | "credits",
  productId: string,
) {
  if (scope === "PLANS" && kind !== "plan") return false;
  if (scope === "CREDITS" && kind !== "credits") return false;
  if (productIds.length === 0) return true;
  return productIds.includes(productId);
}

export function computeDiscountMinor(params: {
  amountMinor: number;
  currency: BillingCurrency;
  discountType: DiscountType;
  discountValue: number;
  fixedCurrency: string | null;
}): number {
  const { amountMinor, currency, discountType, discountValue, fixedCurrency } =
    params;
  if (amountMinor <= 0 || discountValue <= 0) return 0;

  if (discountType === "PERCENT") {
    const pct = Math.min(100, Math.max(0, discountValue));
    return Math.min(amountMinor, Math.floor((amountMinor * pct) / 100));
  }

  const fixedCur = (fixedCurrency ?? "usd").toLowerCase();
  if (fixedCur !== currency) return 0;
  return Math.min(amountMinor, Math.max(0, discountValue));
}

function discountLabel(params: {
  discountType: DiscountType;
  discountValue: number;
  fixedCurrency: string | null;
  currency: BillingCurrency;
}) {
  if (params.discountType === "PERCENT") {
    return `${params.discountValue}% off`;
  }
  const cur = (params.fixedCurrency ?? params.currency).toLowerCase() as BillingCurrency;
  return `${formatMoney(params.discountValue, cur)} off`;
}

function scoreRule(rule: DiscountRule, discountMinor: number) {
  return discountMinor * 1_000 + (rule.priority ?? 0);
}

export async function listActiveOffersForUser(params: {
  userId: string;
  currency: BillingCurrency;
}) {
  const now = new Date();
  const offers = await db.offer.findMany({
    where: {
      active: true,
      OR: [{ userId: null }, { userId: params.userId }],
    },
    orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
  });

  return offers
    .filter((offer) => inWindow(offer.startsAt, offer.endsAt, now))
    .map((offer) => ({
      id: offer.id,
      title: offer.title,
      description: offer.description,
      badgeLabel: offer.badgeLabel ?? discountLabel({
        discountType: offer.discountType,
        discountValue: offer.discountValue,
        fixedCurrency: offer.fixedCurrency,
        currency: params.currency,
      }),
      discountType: offer.discountType,
      discountValue: offer.discountValue,
      fixedCurrency: offer.fixedCurrency,
      scope: offer.scope,
      productIds: offer.productIds,
      userSpecific: Boolean(offer.userId),
      endsAt: offer.endsAt,
    }));
}

export async function resolveCheckoutDiscount(params: {
  userId: string;
  kind: "plan" | "credits";
  productId: string;
  amountMinor: number;
  currency: BillingCurrency;
  couponCode?: string | null;
}): Promise<PricedDiscount> {
  const now = new Date();
  const originalAmountMinor = params.amountMinor;

  let coupon: Coupon | null = null;
  if (params.couponCode?.trim()) {
    const code = params.couponCode.trim().toUpperCase();
    coupon = await db.coupon.findUnique({ where: { code } });
    if (!coupon || !coupon.active) {
      throw new Error("That coupon code is not valid.");
    }
    if (!inWindow(coupon.startsAt, coupon.endsAt, now)) {
      throw new Error("That coupon has expired.");
    }
    if (
      !appliesToProduct(
        coupon.scope,
        coupon.productIds,
        params.kind,
        params.productId,
      )
    ) {
      throw new Error("That coupon does not apply to this product.");
    }
    if (
      coupon.maxRedemptions != null &&
      coupon.redemptionCount >= coupon.maxRedemptions
    ) {
      throw new Error("That coupon has reached its redemption limit.");
    }
    const userUses = await db.paymentOrder.count({
      where: {
        userId: params.userId,
        couponId: coupon.id,
        status: { in: ["PAID", "FULFILLED"] },
      },
    });
    if (userUses >= coupon.maxPerUser) {
      throw new Error("You have already used this coupon.");
    }

    const discountMinor = computeDiscountMinor({
      amountMinor: originalAmountMinor,
      currency: params.currency,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      fixedCurrency: coupon.fixedCurrency,
    });
    if (discountMinor <= 0) {
      throw new Error(
        coupon.discountType === "FIXED"
          ? `That coupon only applies in ${(coupon.fixedCurrency ?? "usd").toUpperCase()}.`
          : "That coupon does not change this price.",
      );
    }

    return {
      originalAmountMinor,
      discountMinor,
      amountMinor: originalAmountMinor - discountMinor,
      label: discountLabel({
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        fixedCurrency: coupon.fixedCurrency,
        currency: params.currency,
      }),
      source: {
        kind: "coupon",
        id: coupon.id,
        code: coupon.code,
        description: coupon.description,
      },
    };
  }

  const offers = await db.offer.findMany({
    where: {
      active: true,
      OR: [{ userId: null }, { userId: params.userId }],
    },
    orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
  });

  let best: { offer: Offer; discountMinor: number } | null = null;
  for (const offer of offers) {
    if (!inWindow(offer.startsAt, offer.endsAt, now)) continue;
    if (
      !appliesToProduct(
        offer.scope,
        offer.productIds,
        params.kind,
        params.productId,
      )
    ) {
      continue;
    }
    const discountMinor = computeDiscountMinor({
      amountMinor: originalAmountMinor,
      currency: params.currency,
      discountType: offer.discountType,
      discountValue: offer.discountValue,
      fixedCurrency: offer.fixedCurrency,
    });
    if (discountMinor <= 0) continue;
    if (
      !best ||
      scoreRule(offer, discountMinor) > scoreRule(best.offer, best.discountMinor)
    ) {
      best = { offer, discountMinor };
    }
  }

  if (!best) {
    return {
      originalAmountMinor,
      discountMinor: 0,
      amountMinor: originalAmountMinor,
      label: "",
      source: null,
    };
  }

  return {
    originalAmountMinor,
    discountMinor: best.discountMinor,
    amountMinor: originalAmountMinor - best.discountMinor,
    label: discountLabel({
      discountType: best.offer.discountType,
      discountValue: best.offer.discountValue,
      fixedCurrency: best.offer.fixedCurrency,
      currency: params.currency,
    }),
    source: {
      kind: "offer",
      id: best.offer.id,
      title: best.offer.title,
      badgeLabel: best.offer.badgeLabel,
    },
  };
}

export async function recordCouponRedemption(params: {
  couponId: string;
  userId: string;
  orderId: string;
}) {
  try {
    await db.$transaction(async (tx) => {
      await tx.couponRedemption.create({
        data: {
          couponId: params.couponId,
          userId: params.userId,
          orderId: params.orderId,
        },
      });
      await tx.coupon.update({
        where: { id: params.couponId },
        data: { redemptionCount: { increment: 1 } },
      });
    });
  } catch (error) {
    // Concurrent fulfill / webhook already recorded this order.
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return;
    }
    throw error;
  }
}
