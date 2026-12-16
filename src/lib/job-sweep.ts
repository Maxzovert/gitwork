import { refundCredits } from "@/lib/credits";
import { notifyIndexingJobFinished } from "@/lib/notifications";
import { db } from "@/server/db";

const INDEX_STALE_MS = 15 * 60 * 1000;
const MEETING_STALE_MS = 10 * 60 * 1000;

async function refundChargeOnce(params: {
  referenceId: string;
  projectId: string;
  reason: "INDEX" | "MEETING";
}) {
  const [charges, refunds] = await Promise.all([
    db.creditTransaction.count({
      where: {
        referenceId: params.referenceId,
        reason: params.reason,
        amount: { lt: 0 },
      },
    }),
    db.creditTransaction.count({
      where: { referenceId: params.referenceId, reason: "REFUND" },
    }),
  ]);
  if (charges <= refunds) return false;

  const charge = await db.creditTransaction.findFirst({
    where: {
      referenceId: params.referenceId,
      reason: params.reason,
      amount: { lt: 0 },
    },
    orderBy: { createdAt: "desc" },
    select: { userId: true, amount: true },
  });
  if (!charge) return false;

  await refundCredits({
    userId: charge.userId,
    amount: Math.abs(charge.amount),
    projectId: params.projectId,
    referenceId: params.referenceId,
  });
  return true;
}

export async function refundIndexChargeOnce(jobId: string, projectId: string) {
  return refundChargeOnce({
    referenceId: jobId,
    projectId,
    reason: "INDEX",
  });
}

/** Mark indexing jobs that stopped reporting progress as failed, and refund once. */
export async function sweepStaleIndexingJobs(projectId?: string) {
  const cutoff = new Date(Date.now() - INDEX_STALE_MS);
  const stale = await db.indexingJob.findMany({
    where: {
      ...(projectId ? { projectId } : {}),
      status: { in: ["QUEUED", "PROCESSING"] },
      updatedAt: { lt: cutoff },
    },
    select: { id: true, projectId: true },
  });

  let failed = 0;
  for (const job of stale) {
    const updated = await db.indexingJob.updateMany({
      where: {
        id: job.id,
        status: { in: ["QUEUED", "PROCESSING"] },
        updatedAt: { lt: cutoff },
      },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        errorMessage: "Indexing stopped before it finished. Start it again.",
      },
    });
    if (updated.count === 0) continue;
    failed += 1;
    await refundIndexChargeOnce(job.id, job.projectId).catch((error) => {
      console.error(`Failed to refund stale indexing job ${job.id}:`, error);
    });
    void notifyIndexingJobFinished({
      jobId: job.id,
      projectId: job.projectId,
      status: "FAILED",
    });
  }

  return { failed };
}

/** Meetings left in PROCESSING after the request died become FAILED, with one refund. */
export async function sweepStaleMeetings() {
  const cutoff = new Date(Date.now() - MEETING_STALE_MS);
  const stale = await db.meeting.findMany({
    where: {
      status: "PROCESSING",
      processingStartedAt: { lt: cutoff },
    },
    select: { id: true, projectId: true },
  });

  let failed = 0;
  for (const meeting of stale) {
    const updated = await db.meeting.updateMany({
      where: {
        id: meeting.id,
        status: "PROCESSING",
        processingStartedAt: { lt: cutoff },
      },
      data: { status: "FAILED", processingStartedAt: null },
    });
    if (updated.count === 0) continue;
    failed += 1;
    await refundChargeOnce({
      referenceId: meeting.id,
      projectId: meeting.projectId,
      reason: "MEETING",
    }).catch((error) => {
      console.error(`Failed to refund stale meeting ${meeting.id}:`, error);
    });
  }

  return { failed };
}
