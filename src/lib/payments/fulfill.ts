import type {
  PaymentOrderKind,
  PaymentOrderStatus,
  PaymentProviderKind,
  PlanTier,
} from "@prisma/client";
import { Prisma } from "@prisma/client";

import { applyPlanPurchase, grantCredits } from "@/lib/credits";
import { recordCouponRedemption } from "@/lib/offers";
import type { PaymentSnapshot } from "@/lib/payments/types";
import { getCreditPack, getPlanProduct } from "@/lib/stripe";
import { db } from "@/server/db";

export type FulfillResult =
  | {
      ok: true;
      kind: "plan";
      userId: string;
      plan: "BASIC" | "PRO";
      sessionId: string;
      alreadyFulfilled?: boolean;
    }
  | {
      ok: true;
      kind: "credits";
      userId: string;
      credits: number;
      granted: number;
      balance: number;
      sessionId: string;
      alreadyFulfilled?: boolean;
    }
  | {
      ok: false;
      reason:
        | "not_paid"
        | "missing_user"
        | "user_mismatch"
        | "invalid_credits"
        | "amount_mismatch"
        | "order_not_found"
        | "unknown_type";
      sessionId: string;
    };

export async function createPendingOrder(params: {
  userId: string;
  kind: PaymentOrderKind;
  productId: string;
  amountMinor: number;
  currency: string;
  credits?: number | null;
  planTier?: PlanTier | null;
  originalAmountMinor?: number | null;
  discountMinor?: number;
  offerId?: string | null;
  couponId?: string | null;
  couponCode?: string | null;
}) {
  return db.paymentOrder.create({
    data: {
      provider: "STRIPE",
      kind: params.kind,
      status: "PENDING",
      productId: params.productId,
      amountMinor: params.amountMinor,
      originalAmountMinor: params.originalAmountMinor ?? params.amountMinor,
      discountMinor: params.discountMinor ?? 0,
      currency: params.currency.toLowerCase(),
      credits: params.credits ?? null,
      planTier: params.planTier ?? null,
      offerId: params.offerId ?? null,
      couponId: params.couponId ?? null,
      couponCode: params.couponCode ?? null,
      userId: params.userId,
    },
  });
}

export async function attachExternalId(params: {
  orderId: string;
  externalId: string;
}) {
  return db.paymentOrder.update({
    where: { id: params.orderId },
    data: { externalId: params.externalId },
  });
}

function amountsMatch(orderAmount: number, paidAmount: number | null) {
  if (paidAmount == null) return false;
  return orderAmount === paidAmount;
}

/**
 * Claim + fulfill a local order after provider confirms payment.
 * Unique (provider, externalId) makes concurrent confirms safe.
 */
export async function fulfillPaidOrder(params: {
  orderId?: string;
  provider?: PaymentProviderKind;
  externalId: string;
  snapshot: PaymentSnapshot;
  expectedUserId?: string;
  providerEventId?: string | null;
}): Promise<FulfillResult> {
  const sessionId = params.externalId;

  if (!params.snapshot.paid) {
    return { ok: false, reason: "not_paid", sessionId };
  }

  const provider = params.provider ?? "STRIPE";

  let order = params.orderId
    ? await db.paymentOrder.findUnique({ where: { id: params.orderId } })
    : await db.paymentOrder.findUnique({
        where: {
          provider_externalId: { provider, externalId: params.externalId },
        },
      });

  // Legacy sessions created before PaymentOrder existed — synthesize from catalog.
  if (!order) {
    const meta = params.snapshot.metadata;
    const userId = meta.userId;
    if (!userId) {
      return { ok: false, reason: "missing_user", sessionId };
    }
    if (params.expectedUserId && params.expectedUserId !== userId) {
      return { ok: false, reason: "user_mismatch", sessionId };
    }

    const type = meta.type ?? "credits";
    try {
      if (type === "plan") {
        const product = meta.productId ? getPlanProduct(meta.productId) : null;
        if (!product || params.snapshot.amountMinor == null) {
          return { ok: false, reason: "unknown_type", sessionId };
        }
        order = await db.paymentOrder.create({
          data: {
            provider,
            externalId: params.externalId,
            kind: "PLAN",
            status: "PAID",
            productId: product.id,
            amountMinor: params.snapshot.amountMinor,
            currency: (params.snapshot.currency ?? "usd").toLowerCase(),
            planTier: product.plan,
            userId,
            providerEventId: params.providerEventId ?? null,
          },
        });
      } else {
        const pack = meta.packId ? getCreditPack(meta.packId) : null;
        if (!pack || params.snapshot.amountMinor == null) {
          return { ok: false, reason: "invalid_credits", sessionId };
        }
        order = await db.paymentOrder.create({
          data: {
            provider,
            externalId: params.externalId,
            kind: "CREDITS",
            status: "PAID",
            productId: pack.id,
            amountMinor: params.snapshot.amountMinor,
            currency: (params.snapshot.currency ?? "usd").toLowerCase(),
            credits: pack.credits,
            userId,
            providerEventId: params.providerEventId ?? null,
          },
        });
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        order = await db.paymentOrder.findUnique({
          where: {
            provider_externalId: { provider, externalId: params.externalId },
          },
        });
      } else {
        throw error;
      }
    }
  }

  if (!order) {
    return { ok: false, reason: "order_not_found", sessionId };
  }

  if (params.expectedUserId && params.expectedUserId !== order.userId) {
    return { ok: false, reason: "user_mismatch", sessionId };
  }

  if (
    !amountsMatch(order.amountMinor, params.snapshot.amountMinor) ||
    (params.snapshot.currency &&
      order.currency !== params.snapshot.currency.toLowerCase())
  ) {
    return { ok: false, reason: "amount_mismatch", sessionId };
  }

  if (order.status === "FULFILLED") {
    if (order.kind === "PLAN" && order.planTier && order.planTier !== "FREE") {
      return {
        ok: true,
        kind: "plan",
        userId: order.userId,
        plan: order.planTier,
        sessionId,
        alreadyFulfilled: true,
      };
    }
    const balance = await grantCredits({
      userId: order.userId,
      amount: 0,
      referenceId: sessionId,
    });
    return {
      ok: true,
      kind: "credits",
      userId: order.userId,
      credits: order.credits ?? 0,
      granted: 0,
      balance: balance.balance,
      sessionId,
      alreadyFulfilled: true,
    };
  }

  // Claim fulfillment atomically.
  const claimed = await db.paymentOrder.updateMany({
    where: {
      id: order.id,
      status: { in: ["PENDING", "PAID"] satisfies PaymentOrderStatus[] },
    },
    data: {
      status: "FULFILLED",
      externalId: params.externalId,
      providerEventId: params.providerEventId ?? order.providerEventId,
      fulfilledAt: new Date(),
    },
  });

  if (claimed.count === 0) {
    const current = await db.paymentOrder.findUniqueOrThrow({
      where: { id: order.id },
    });
    if (current.status === "FULFILLED") {
      return fulfillPaidOrder({
        ...params,
        orderId: current.id,
      });
    }
    return { ok: false, reason: "unknown_type", sessionId };
  }

  if (order.couponId) {
    await recordCouponRedemption({
      couponId: order.couponId,
      userId: order.userId,
      orderId: order.id,
    });
  }

  if (order.kind === "PLAN") {
    const plan =
      order.planTier === "PRO" || order.planTier === "BASIC"
        ? order.planTier
        : null;
    if (!plan) {
      return { ok: false, reason: "unknown_type", sessionId };
    }
    const product = getPlanProduct(order.productId);
    await applyPlanPurchase({
      userId: order.userId,
      plan,
      referenceId: sessionId,
      days: product?.days,
      creditPeriods: product?.creditPeriods,
    });
    return { ok: true, kind: "plan", userId: order.userId, plan, sessionId };
  }

  const credits = order.credits ?? 0;
  if (credits <= 0) {
    return { ok: false, reason: "invalid_credits", sessionId };
  }

  const result = await grantCredits({
    userId: order.userId,
    amount: credits,
    referenceId: sessionId,
    reason: "GRANT",
  });

  return {
    ok: true,
    kind: "credits",
    userId: order.userId,
    credits,
    granted: result.granted,
    balance: result.balance,
    sessionId,
  };
}

export async function fulfillByExternalId(params: {
  externalId: string;
  snapshot: PaymentSnapshot;
  expectedUserId?: string;
  providerEventId?: string | null;
}): Promise<FulfillResult> {
  const { withRedisLock } = await import("@/lib/redis-lock");
  const { REDIS_KEYS } = await import("@/lib/redis");
  const orderId = params.snapshot.metadata.orderId;

  const run = () =>
    fulfillPaidOrder({
      orderId: orderId || undefined,
      externalId: params.externalId,
      snapshot: params.snapshot,
      expectedUserId: params.expectedUserId,
      providerEventId: params.providerEventId,
    });

  try {
    return await withRedisLock({
      key: REDIS_KEYS.fulfillLock(params.externalId),
      ttlSeconds: 30,
      fn: run,
    });
  } catch (error) {
    // Lock contention: fall through to DB claim (still race-safe via PaymentOrder).
    if (
      error instanceof Error &&
      error.message.includes("Could not acquire lock")
    ) {
      return run();
    }
    throw error;
  }
}
