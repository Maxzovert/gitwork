import type { CreditReason, PlanTier } from "@prisma/client";

import {
  AI_CREDIT_COSTS,
  architectureCostForAccess,
  getPlanEntitlements,
  indexCost,
  overviewCostForDepth,
  qaCostForDepth,
} from "@/lib/plans";
import { db } from "@/server/db";

/** @deprecated Prefer AI_CREDIT_COSTS / helpers from `@/lib/plans`. Kept for call-site aliases. */
export const CREDIT_COSTS = {
  QA: AI_CREDIT_COSTS.QA_FULL,
  OVERVIEW: AI_CREDIT_COSTS.OVERVIEW_FULL,
  MEETING: AI_CREDIT_COSTS.MEETING,
  CHANGELOG: AI_CREDIT_COSTS.CHANGELOG,
  COMMIT_SUMMARY: AI_CREDIT_COSTS.COMMIT_SUMMARY,
  DIGEST: AI_CREDIT_COSTS.DIGEST,
} as const;

export {
  indexCost,
  qaCostForDepth,
  overviewCostForDepth,
  architectureCostForAccess,
  AI_CREDIT_COSTS,
};

export class InsufficientCreditsError extends Error {
  constructor(
    public readonly required: number,
    public readonly balance: number,
  ) {
    super(
      `Out of AI credits. This action needs ${required.toLocaleString()} credit${required === 1 ? "" : "s"}; you have ${balance.toLocaleString()}. Saved projects and past answers are kept — top up or wait for your plan refresh.`,
    );
    this.name = "InsufficientCreditsError";
  }
}

export async function getBalance(userId: string) {
  await ensureCreditPeriod(userId);
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { credits: true },
  });
  return user?.credits ?? 0;
}

/**
 * Enforce 30-day paid pass expiry.
 * When BASIC/PRO period ends → downgrade to FREE and keep remaining credits
 * (no silent paid refill). FREE is lifetime.
 */
export async function ensureCreditPeriod(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      plan: true,
      credits: true,
      creditPeriodEndsAt: true,
    },
  });
  if (!user) return null;

  const entitlements = getPlanEntitlements(user.plan);

  // One-time migration from legacy default (150) → Free lifetime pool.
  if (user.plan === "FREE" && user.credits === 150) {
    await db.user.update({
      where: { id: userId },
      data: { credits: entitlements.credits.amount },
    });
    return { ...user, credits: entitlements.credits.amount };
  }

  if (entitlements.credits.mode !== "period") {
    return user;
  }

  const now = new Date();
  const ended =
    !user.creditPeriodEndsAt ||
    user.creditPeriodEndsAt.getTime() <= now.getTime();

  if (!ended) return user;

  // Conditional update avoids concurrent double-expiry races.
  const updated = await db.$transaction(async (tx) => {
    const claimed = await tx.user.updateMany({
      where: {
        id: userId,
        plan: user.plan,
        OR: [
          { creditPeriodEndsAt: null },
          { creditPeriodEndsAt: { lte: now } },
        ],
      },
      data: {
        plan: "FREE",
        creditPeriodEndsAt: null,
      },
    });

    if (claimed.count === 0) {
      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          plan: true,
          credits: true,
          creditPeriodEndsAt: true,
        },
      });
    }

    await tx.planChange.create({
      data: {
        userId,
        fromPlan: user.plan,
        toPlan: "FREE",
        reason: "period_expired",
        periodEndsAt: user.creditPeriodEndsAt,
      },
    });

    return tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        plan: true,
        credits: true,
        creditPeriodEndsAt: true,
      },
    });
  });

  return updated;
}

/** Effective entitlements after enforcing period expiry. */
export async function effectiveEntitlements(userId: string) {
  const billing = await getUserBilling(userId);
  return billing.entitlements;
}

export async function getUserBilling(userId: string) {
  const refreshed = await ensureCreditPeriod(userId);
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      credits: true,
      plan: true,
      creditPeriodEndsAt: true,
    },
  });
  const plan = user?.plan ?? refreshed?.plan ?? "FREE";
  const entitlements = getPlanEntitlements(plan);
  return {
    balance: user?.credits ?? 0,
    plan,
    creditPeriodEndsAt: user?.creditPeriodEndsAt ?? null,
    entitlements,
  };
}

/** Prefer the acting user; fall back to the project owner (webhook jobs). */
export async function resolveBillingUserId(
  projectId: string,
  actorUserId?: string | null,
) {
  if (actorUserId) return actorUserId;

  const owner = await db.userToProject.findFirst({
    where: { projectId, role: "OWNER" },
    orderBy: { createdAt: "asc" },
    select: { userId: true },
  });
  return owner?.userId ?? null;
}

export async function resolveProjectOwnerPlan(
  projectId: string,
): Promise<PlanTier> {
  const ownerId = await resolveBillingUserId(projectId, null);
  if (!ownerId) return "FREE";
  await ensureCreditPeriod(ownerId);
  const owner = await db.user.findUnique({
    where: { id: ownerId },
    select: { plan: true },
  });
  return owner?.plan ?? "FREE";
}

export async function spendCredits(params: {
  userId: string;
  amount: number;
  reason: CreditReason;
  projectId?: string | null;
  referenceId?: string | null;
}) {
  await ensureCreditPeriod(params.userId);

  const amount = Math.max(0, Math.floor(params.amount));
  if (amount === 0) {
    const balance = await getBalance(params.userId);
    return { balance, spent: 0 };
  }

  return await db.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: { id: params.userId, credits: { gte: amount } },
      data: { credits: { decrement: amount } },
    });

    if (updated.count === 0) {
      const balance = await tx.user.findUnique({
        where: { id: params.userId },
        select: { credits: true },
      });
      throw new InsufficientCreditsError(amount, balance?.credits ?? 0);
    }

    const user = await tx.user.findUniqueOrThrow({
      where: { id: params.userId },
      select: { credits: true },
    });

    await tx.creditTransaction.create({
      data: {
        userId: params.userId,
        projectId: params.projectId ?? null,
        amount: -amount,
        balanceAfter: user.credits,
        reason: params.reason,
        referenceId: params.referenceId ?? null,
      },
    });

    return { balance: user.credits, spent: amount };
  });
}

export async function refundCredits(params: {
  userId: string;
  amount: number;
  projectId?: string | null;
  referenceId?: string | null;
}) {
  const amount = Math.max(0, Math.floor(params.amount));
  if (amount === 0) return { balance: await getBalance(params.userId) };

  return await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: params.userId },
      data: { credits: { increment: amount } },
    });

    const user = await tx.user.findUniqueOrThrow({
      where: { id: params.userId },
      select: { credits: true },
    });

    await tx.creditTransaction.create({
      data: {
        userId: params.userId,
        projectId: params.projectId ?? null,
        amount,
        balanceAfter: user.credits,
        reason: "REFUND",
        referenceId: params.referenceId ?? null,
      },
    });

    return { balance: user.credits };
  });
}

/** Idempotent grant (Stripe top-up or plan purchase). */
export async function grantCredits(params: {
  userId: string;
  amount: number;
  referenceId?: string | null;
  reason?: "GRANT" | "PLAN_ALLOTMENT";
}) {
  const amount = Math.max(0, Math.floor(params.amount));
  if (amount === 0) return { balance: await getBalance(params.userId), granted: 0 };

  if (params.referenceId) {
    const existing = await db.creditTransaction.findFirst({
      where: {
        userId: params.userId,
        reason: { in: ["GRANT", "PLAN_ALLOTMENT"] },
        referenceId: params.referenceId,
      },
      select: { id: true },
    });
    if (existing) {
      return { balance: await getBalance(params.userId), granted: 0 };
    }
  }

  return await db.$transaction(async (tx) => {
    if (params.referenceId) {
      const existing = await tx.creditTransaction.findFirst({
        where: {
          userId: params.userId,
          reason: { in: ["GRANT", "PLAN_ALLOTMENT"] },
          referenceId: params.referenceId,
        },
        select: { id: true },
      });
      if (existing) {
        const user = await tx.user.findUniqueOrThrow({
          where: { id: params.userId },
          select: { credits: true },
        });
        return { balance: user.credits, granted: 0 };
      }
    }

    await tx.user.update({
      where: { id: params.userId },
      data: { credits: { increment: amount } },
    });

    const user = await tx.user.findUniqueOrThrow({
      where: { id: params.userId },
      select: { credits: true },
    });

    await tx.creditTransaction.create({
      data: {
        userId: params.userId,
        amount,
        balanceAfter: user.credits,
        reason: params.reason ?? "GRANT",
        referenceId: params.referenceId ?? null,
      },
    });

    return { balance: user.credits, granted: amount };
  });
}

/** Apply a paid plan: set tier + period + allotment (does not delete projects/history). */
export async function applyPlanPurchase(params: {
  userId: string;
  plan: Exclude<PlanTier, "FREE">;
  referenceId: string;
  /** Pass length. Monthly products are 30 days; yearly products are 365. */
  days?: number;
  /** How many monthly credit allotments to grant. Yearly products grant 12. */
  creditPeriods?: number;
}) {
  const entitlements = getPlanEntitlements(params.plan);
  const days = params.days ?? entitlements.credits.days ?? 30;
  const periods = Math.max(1, params.creditPeriods ?? 1);
  const periodEnd = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const allotment = entitlements.credits.amount * periods;

  const existing = await db.creditTransaction.findFirst({
    where: {
      userId: params.userId,
      referenceId: params.referenceId,
    },
    select: { id: true },
  });
  if (existing) {
    return getUserBilling(params.userId);
  }

  await db.$transaction(async (tx) => {
    const before = await tx.user.findUniqueOrThrow({
      where: { id: params.userId },
      select: { plan: true, credits: true },
    });

    // Preserve unused purchased/top-up credits above the new allotment.
    const nextCredits = Math.max(before.credits, allotment);

    const row = await tx.user.update({
      where: { id: params.userId },
      data: {
        plan: params.plan,
        credits: nextCredits,
        creditPeriodEndsAt: periodEnd,
      },
      select: { credits: true },
    });

    const granted = Math.max(0, nextCredits - before.credits);
    await tx.creditTransaction.create({
      data: {
        userId: params.userId,
        amount: granted,
        balanceAfter: row.credits,
        reason: "PLAN_ALLOTMENT",
        referenceId: params.referenceId,
      },
    });

    await tx.planChange.create({
      data: {
        userId: params.userId,
        fromPlan: before.plan,
        toPlan: params.plan,
        reason: "stripe_checkout",
        periodEndsAt: periodEnd,
      },
    });
  });

  return getUserBilling(params.userId);
}

export function isOutOfCreditsError(error: unknown) {
  return (
    error instanceof InsufficientCreditsError ||
    (error instanceof Error && error.message.startsWith("Out of AI credits"))
  );
}
