import type { CreditReason } from "@prisma/client";

import { db } from "@/server/db";

export const CREDIT_COSTS = {
  QA: 1,
  OVERVIEW: 5,
  MEETING: 10,
  CHANGELOG: 3,
  COMMIT_SUMMARY: 1,
  DIGEST: 5,
} as const;

export function indexCost(fileCount: number) {
  if (fileCount <= 0) return 0;
  return Math.ceil(fileCount / 5);
}

export class InsufficientCreditsError extends Error {
  constructor(
    public readonly required: number,
    public readonly balance: number,
  ) {
    super(
      `Out of credits. This action needs ${required} credit${required === 1 ? "" : "s"}; you have ${balance}.`,
    );
    this.name = "InsufficientCreditsError";
  }
}

export async function getBalance(userId: string) {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { credits: true },
  });
  return user?.credits ?? 0;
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

export async function spendCredits(params: {
  userId: string;
  amount: number;
  reason: CreditReason;
  projectId?: string | null;
  referenceId?: string | null;
}) {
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

export function isOutOfCreditsError(error: unknown) {
  return (
    error instanceof InsufficientCreditsError ||
    (error instanceof Error && error.message.startsWith("Out of credits"))
  );
}
