import type { PromoCampaign, PromoClaim, PromoClaimStatus } from "@prisma/client";
import { Prisma } from "@prisma/client";

import {
  type BillingCurrency,
  currencyFromCountry,
  formatMoney,
  planAmountMinor,
} from "@/lib/billing-currency";
import { applyPlanPurchase, ensureCreditPeriod } from "@/lib/credits";
import { appBaseUrl, getStripe, isStripeConfigured } from "@/lib/stripe";
import { db } from "@/server/db";

import {
  campaignIsOpen,
  PROMO_CAMPAIGN_ID,
  PROMO_RESERVATION_MS,
} from "@/lib/promo-campaign-shared";

export {
  campaignIsOpen,
  PROMO_CAMPAIGN_ID,
  PROMO_RESERVATION_MS,
} from "@/lib/promo-campaign-shared";

const ACTIVE_CLAIM_STATUSES: PromoClaimStatus[] = [
  "ACTIVE_TRIAL",
  "ACTIVE_PAID",
  "CANCEL_AT_PERIOD_END",
];

export async function ensurePromoCampaign(): Promise<PromoCampaign> {
  return db.promoCampaign.upsert({
    where: { id: PROMO_CAMPAIGN_ID },
    create: { id: PROMO_CAMPAIGN_ID, enabled: false },
    update: {},
  });
}

export async function releaseExpiredReservations(campaignId = PROMO_CAMPAIGN_ID) {
  const now = new Date();
  await db.promoClaim.updateMany({
    where: {
      campaignId,
      status: "RESERVED",
      reservationExpiresAt: { lt: now },
    },
    data: {
      status: "FAILED",
      lastError: "Reservation expired before payment method setup completed.",
    },
  });
}

export async function getPromoPublicStatus() {
  const campaign = await ensurePromoCampaign();
  await releaseExpiredReservations(campaign.id);

  const remaining = Math.max(0, campaign.maxClaims - campaign.claimedCount);
  const open = campaignIsOpen(campaign);

  return {
    enabled: campaign.enabled,
    open: open && remaining > 0,
    title: campaign.title,
    description: campaign.description,
    badgeLabel: campaign.badgeLabel,
    maxClaims: campaign.maxClaims,
    claimedCount: campaign.claimedCount,
    remaining,
    expiresAt: campaign.expiresAt,
    trialDays: campaign.trialDays,
    showLanding: campaign.showLanding && open && remaining > 0,
    showDashboard: campaign.showDashboard && open && remaining > 0,
    planLabel: "Pro",
  };
}

async function billingCurrencyForUser(userId: string): Promise<BillingCurrency> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { preferredCountry: true },
  });
  return currencyFromCountry(user?.preferredCountry);
}

export function monthlyProPrice(currency: BillingCurrency) {
  const amountMinor = planAmountMinor("pro_30d", currency);
  return {
    amountMinor,
    currency,
    priceLabel: formatMoney(amountMinor, currency),
    cadence: "/ month after free trial",
  };
}

export async function getPromoEligibility(userId: string) {
  await ensureCreditPeriod(userId);
  const [campaign, user, claim] = await Promise.all([
    ensurePromoCampaign(),
    db.user.findUnique({
      where: { id: userId },
      select: {
        plan: true,
        creditPeriodEndsAt: true,
        stripeCustomerId: true,
      },
    }),
    db.promoClaim.findUnique({ where: { userId } }),
  ]);

  if (!user) {
    throw new Error("User not found");
  }

  await releaseExpiredReservations(campaign.id);
  const fresh = await db.promoCampaign.findUniqueOrThrow({
    where: { id: campaign.id },
  });

  const currency = await billingCurrencyForUser(userId);
  const price = monthlyProPrice(currency);
  const remaining = Math.max(0, fresh.maxClaims - fresh.claimedCount);
  const open = campaignIsOpen(fresh);

  const alreadyClaimed = Boolean(
    claim &&
      (ACTIVE_CLAIM_STATUSES.includes(claim.status) ||
        claim.status === "CANCELLED" ||
        claim.status === "EXPIRED"),
  );

  const paidOrActive = user.plan === "BASIC" || user.plan === "PRO";

  const eligible =
    open &&
    remaining > 0 &&
    !alreadyClaimed &&
    !paidOrActive &&
    (!claim || claim.status === "FAILED" || claim.status === "RESERVED");

  return {
    public: {
      enabled: fresh.enabled,
      open: open && remaining > 0,
      title: fresh.title,
      description: fresh.description,
      badgeLabel: fresh.badgeLabel,
      maxClaims: fresh.maxClaims,
      claimedCount: fresh.claimedCount,
      remaining,
      expiresAt: fresh.expiresAt,
      trialDays: fresh.trialDays,
      showLanding: fresh.showLanding && open && remaining > 0,
      showDashboard: fresh.showDashboard && open && remaining > 0,
      planLabel: "Pro" as const,
    },
    eligible,
    reason: !open
      ? "Campaign is not available."
      : remaining <= 0
        ? "All free Pro spots have been claimed."
        : alreadyClaimed
          ? "You already used this promotional offer."
          : paidOrActive
            ? "This offer is for Free plan users only."
            : null,
    price,
    claim,
  };
}

export async function reservePromoClaim(userId: string) {
  if (!isStripeConfigured()) {
    throw new Error("Stripe is not configured.");
  }
  await ensureCreditPeriod(userId);

  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM "PromoCampaign" WHERE id = ${PROMO_CAMPAIGN_ID} FOR UPDATE`;

      await tx.promoClaim.updateMany({
        where: {
          campaignId: PROMO_CAMPAIGN_ID,
          status: "RESERVED",
          reservationExpiresAt: { lt: new Date() },
        },
        data: {
          status: "FAILED",
          lastError: "Reservation expired before payment method setup completed.",
        },
      });

      const campaign = await tx.promoCampaign.findUniqueOrThrow({
        where: { id: PROMO_CAMPAIGN_ID },
      });
      if (!campaignIsOpen(campaign)) {
        throw new Error("This promotional campaign is no longer available.");
      }

      const reservedOpen = await tx.promoClaim.count({
        where: {
          campaignId: PROMO_CAMPAIGN_ID,
          status: "RESERVED",
          reservationExpiresAt: { gt: new Date() },
        },
      });
      const held = campaign.claimedCount + reservedOpen;
      if (held >= campaign.maxClaims) {
        throw new Error("No free Pro spots remaining.");
      }

      const user = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          plan: true,
          creditPeriodEndsAt: true,
          emailAdress: true,
          stripeCustomerId: true,
          preferredCountry: true,
        },
      });

      if (user.plan === "BASIC" || user.plan === "PRO") {
        throw new Error("This offer is for Free plan users only.");
      }

      const existing = await tx.promoClaim.findUnique({ where: { userId } });
      if (
        existing &&
        (ACTIVE_CLAIM_STATUSES.includes(existing.status) ||
          existing.status === "CANCELLED" ||
          existing.status === "EXPIRED")
      ) {
        throw new Error("You already used this promotional offer.");
      }

      const reservationExpiresAt = new Date(Date.now() + PROMO_RESERVATION_MS);

      const claim =
        existing &&
        (existing.status === "FAILED" || existing.status === "RESERVED")
          ? await tx.promoClaim.update({
              where: { id: existing.id },
              data: {
                status: "RESERVED",
                reservationExpiresAt,
                lastError: null,
                stripeCheckoutSessionId: null,
                stripeSubscriptionId: null,
                slotNumber: null,
              },
            })
          : await tx.promoClaim.create({
              data: {
                campaignId: PROMO_CAMPAIGN_ID,
                userId,
                status: "RESERVED",
                reservationExpiresAt,
              },
            });

      return { campaign, claim, user };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}

export async function createPromoCheckoutSession(params: {
  userId: string;
  email?: string;
}) {
  const { campaign, claim, user } = await reservePromoClaim(params.userId);
  const stripe = getStripe();
  const currency = await billingCurrencyForUser(params.userId);
  const amountMinor = planAmountMinor("pro_30d", currency);
  const base = appBaseUrl();

  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: params.email || user.emailAdress || undefined,
      metadata: { userId: params.userId },
    });
    customerId = customer.id;
    await db.user.update({
      where: { id: params.userId },
      data: { stripeCustomerId: customerId },
    });
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: params.userId,
    success_url: `${base}/settings?tab=plan&promo=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/settings?tab=plan&promo=cancelled`,
    payment_method_collection: "always",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency,
          unit_amount: amountMinor,
          recurring: { interval: "month" },
          product_data: {
            name: "Gitwork Pro",
            description: `${campaign.trialDays}-day free trial, then ${formatMoney(amountMinor, currency)}/month. Cancel anytime.`,
          },
        },
      },
    ],
    subscription_data: {
      trial_period_days: campaign.trialDays,
      metadata: {
        type: "promo_pro",
        promoClaimId: claim.id,
        userId: params.userId,
        campaignId: campaign.id,
        planTier: campaign.planTier,
      },
    },
    metadata: {
      type: "promo_pro",
      promoClaimId: claim.id,
      userId: params.userId,
      campaignId: campaign.id,
    },
  });

  await db.promoClaim.update({
    where: { id: claim.id },
    data: {
      stripeCustomerId: customerId,
      stripeCheckoutSessionId: session.id,
    },
  });

  if (!session.url) {
    throw new Error("Stripe did not return a checkout URL.");
  }

  return {
    url: session.url,
    sessionId: session.id,
    claimId: claim.id,
    priceLabel: formatMoney(amountMinor, currency),
    trialDays: campaign.trialDays,
  };
}

async function nextSlotNumber(tx: Prisma.TransactionClient, campaignId: string) {
  const last = await tx.promoClaim.findFirst({
    where: { campaignId, slotNumber: { not: null } },
    orderBy: { slotNumber: "desc" },
    select: { slotNumber: true },
  });
  return (last?.slotNumber ?? 0) + 1;
}

export async function activatePromoFromCheckout(params: {
  sessionId: string;
  subscriptionId: string;
  customerId: string | null;
  paymentMethodBrand?: string | null;
  paymentMethodLast4?: string | null;
  trialEnd: Date | null;
  currentPeriodEnd: Date | null;
}) {
  return db.$transaction(async (tx) => {
    const claim = await tx.promoClaim.findUnique({
      where: { stripeCheckoutSessionId: params.sessionId },
      include: { campaign: true },
    });
    if (!claim) {
      return { ok: false as const, reason: "claim_not_found" as const };
    }
    if (ACTIVE_CLAIM_STATUSES.includes(claim.status)) {
      return { ok: true as const, already: true as const, claim };
    }

    await tx.$executeRaw`SELECT id FROM "PromoCampaign" WHERE id = ${claim.campaignId} FOR UPDATE`;
    const campaign = await tx.promoCampaign.findUniqueOrThrow({
      where: { id: claim.campaignId },
    });

    if (campaign.claimedCount >= campaign.maxClaims) {
      await tx.promoClaim.update({
        where: { id: claim.id },
        data: {
          status: "FAILED",
          lastError: "Campaign filled before activation completed.",
        },
      });
      return { ok: false as const, reason: "campaign_full" as const };
    }

    const slotNumber = await nextSlotNumber(tx, claim.campaignId);
    const trialEndsAt =
      params.trialEnd ??
      new Date(Date.now() + campaign.trialDays * 24 * 60 * 60 * 1000);

    const updated = await tx.promoClaim.update({
      where: { id: claim.id },
      data: {
        status: "ACTIVE_TRIAL",
        slotNumber,
        stripeSubscriptionId: params.subscriptionId,
        stripeCustomerId: params.customerId ?? claim.stripeCustomerId,
        trialStartsAt: new Date(),
        trialEndsAt,
        currentPeriodEnd: params.currentPeriodEnd ?? trialEndsAt,
        paymentMethodBrand: params.paymentMethodBrand ?? null,
        paymentMethodLast4: params.paymentMethodLast4 ?? null,
        reservationExpiresAt: null,
        lastError: null,
      },
    });

    await tx.promoCampaign.update({
      where: { id: claim.campaignId },
      data: { claimedCount: { increment: 1 } },
    });

    if (params.customerId) {
      await tx.user.update({
        where: { id: claim.userId },
        data: { stripeCustomerId: params.customerId },
      });
    }

    return { ok: true as const, already: false as const, claim: updated, campaign };
  }).then(async (result) => {
    if (!result.ok) return result;

    const campaign = result.already ? result.claim.campaign : result.campaign;
    const tier = campaign?.planTier;
    const plan = tier === "PRO" ? "PRO" : "BASIC";
    await applyPlanPurchase({
      userId: result.claim.userId,
      plan,
      referenceId: `promo:${result.claim.id}`,
    });

    if (!result.already && result.claim.trialEndsAt) {
      await db.user.update({
        where: { id: result.claim.userId },
        data: { creditPeriodEndsAt: result.claim.trialEndsAt },
      });
    }

    return result;
  });
}

export async function markPromoCheckoutFailed(sessionId: string, message: string) {
  const claim = await db.promoClaim.findUnique({
    where: { stripeCheckoutSessionId: sessionId },
  });
  if (!claim || claim.status !== "RESERVED") return;

  await db.$transaction([
    db.promoClaim.update({
      where: { id: claim.id },
      data: { status: "FAILED", lastError: message },
    }),
    db.promoCampaign.update({
      where: { id: claim.campaignId },
      data: { failedSetups: { increment: 1 } },
    }),
  ]);
}

export async function syncPromoSubscription(params: {
  subscriptionId: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  trialEnd: Date | null;
  currentPeriodEnd: Date | null;
  paymentMethodBrand?: string | null;
  paymentMethodLast4?: string | null;
}) {
  const claim = await db.promoClaim.findUnique({
    where: { stripeSubscriptionId: params.subscriptionId },
    include: { campaign: true },
  });
  if (!claim) return null;

  let nextStatus: PromoClaimStatus = claim.status;
  if (params.status === "trialing") nextStatus = "ACTIVE_TRIAL";
  else if (params.status === "active") {
    nextStatus = params.cancelAtPeriodEnd
      ? "CANCEL_AT_PERIOD_END"
      : "ACTIVE_PAID";
  } else if (
    params.status === "canceled" ||
    params.status === "unpaid" ||
    params.status === "incomplete_expired"
  ) {
    nextStatus = "CANCELLED";
  }

  const updated = await db.promoClaim.update({
    where: { id: claim.id },
    data: {
      status: nextStatus,
      cancelAtPeriodEnd: params.cancelAtPeriodEnd,
      trialEndsAt: params.trialEnd ?? claim.trialEndsAt,
      currentPeriodEnd: params.currentPeriodEnd ?? claim.currentPeriodEnd,
      paymentMethodBrand:
        params.paymentMethodBrand ?? claim.paymentMethodBrand,
      paymentMethodLast4:
        params.paymentMethodLast4 ?? claim.paymentMethodLast4,
      cancelledAt:
        nextStatus === "CANCELLED" ? new Date() : claim.cancelledAt,
    },
  });

  if (nextStatus === "ACTIVE_PAID" && claim.status !== "ACTIVE_PAID") {
    await applyPlanPurchase({
      userId: claim.userId,
      plan: claim.campaign.planTier === "PRO" ? "PRO" : "BASIC",
      referenceId: `promo-renew:${claim.id}:${params.currentPeriodEnd?.toISOString() ?? Date.now()}`,
    });
  }

  if (nextStatus === "CANCELLED") {
    // Keep access until period end if still in future.
    const end = params.currentPeriodEnd ?? claim.currentPeriodEnd;
    if (end && end.getTime() > Date.now()) {
      await db.user.update({
        where: { id: claim.userId },
        data: { creditPeriodEndsAt: end },
      });
    }
  }

  return updated;
}

export async function cancelPromoSubscription(userId: string) {
  const claim = await db.promoClaim.findUnique({ where: { userId } });
  if (!claim?.stripeSubscriptionId) {
    throw new Error("No promotional subscription found.");
  }
  if (
    claim.status !== "ACTIVE_TRIAL" &&
    claim.status !== "ACTIVE_PAID" &&
    claim.status !== "CANCEL_AT_PERIOD_END"
  ) {
    throw new Error("This subscription cannot be cancelled.");
  }

  const stripe = getStripe();
  const sub = await stripe.subscriptions.update(claim.stripeSubscriptionId, {
    cancel_at_period_end: true,
  });

  const { subscriptionPeriodEnd, subscriptionTrialEnd } = await import(
    "@/lib/stripe-subscription"
  );

  return syncPromoSubscription({
    subscriptionId: claim.stripeSubscriptionId,
    status: sub.status,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    trialEnd: subscriptionTrialEnd(sub),
    currentPeriodEnd: subscriptionPeriodEnd(sub),
  });
}

export async function getPromoAdminAnalytics() {
  const campaign = await ensurePromoCampaign();
  await releaseExpiredReservations(campaign.id);

  const [
    activeTrials,
    activePaid,
    cancelAtEnd,
    cancelled,
    failed,
    reserved,
  ] = await Promise.all([
    db.promoClaim.count({
      where: { campaignId: campaign.id, status: "ACTIVE_TRIAL" },
    }),
    db.promoClaim.count({
      where: { campaignId: campaign.id, status: "ACTIVE_PAID" },
    }),
    db.promoClaim.count({
      where: { campaignId: campaign.id, status: "CANCEL_AT_PERIOD_END" },
    }),
    db.promoClaim.count({
      where: { campaignId: campaign.id, status: "CANCELLED" },
    }),
    db.promoClaim.count({
      where: { campaignId: campaign.id, status: "FAILED" },
    }),
    db.promoClaim.count({
      where: {
        campaignId: campaign.id,
        status: "RESERVED",
        reservationExpiresAt: { gt: new Date() },
      },
    }),
  ]);

  const successful = campaign.claimedCount;
  const conversionRate =
    successful > 0 ? Math.round((activePaid / successful) * 1000) / 10 : 0;

  return {
    campaign,
    remaining: Math.max(0, campaign.maxClaims - campaign.claimedCount),
    activeTrials,
    activePaid,
    cancelAtEnd,
    cancelled,
    failed,
    reserved,
    failedSetups: campaign.failedSetups,
    conversionRate,
  };
}

export type { PromoClaim };
