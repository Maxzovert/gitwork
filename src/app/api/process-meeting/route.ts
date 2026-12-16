import { processMeeting } from "@/lib/assembly";
import { getSessionUser } from "@/lib/auth0";
import {
  AI_CREDIT_COSTS,
  InsufficientCreditsError,
  getUserBilling,
  refundCredits,
  spendCredits,
} from "@/lib/credits";
import { isAllowedMeetingUrl } from "@/lib/meeting-url";
import { notifyMeetingFinished } from "@/lib/notifications";
import { PlanForbiddenError, planAllows } from "@/lib/plans";
import { rateLimit } from "@/lib/rate-limit";
import { MfaRequiredError, assertMfaSatisfied } from "@/lib/security-session";
import { AccountBannedError, assertUserNotBanned } from "@/lib/user-access";
import { db } from "@/server/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const bodyParser = z.object({
  meetingUrl: z.string().url().optional(),
  projectId: z.string().min(1),
  meetingId: z.string().min(1),
});

const MEETING_LOCK_MS = 5 * 60 * 1000;

async function meetingChargeIsOpen(meetingId: string) {
  const [charges, refunds] = await Promise.all([
    db.creditTransaction.count({
      where: { referenceId: meetingId, reason: "MEETING", amount: { lt: 0 } },
    }),
    db.creditTransaction.count({
      where: { referenceId: meetingId, reason: "REFUND" },
    }),
  ]);
  return charges > refunds;
}

export const maxDuration = 300; //5 mins
export async function POST(req: NextRequest) {
  const sessionUser = await getSessionUser();
  const userId = sessionUser?.userId;

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    await assertUserNotBanned(userId);
    await assertMfaSatisfied(userId);
  } catch (error) {
    if (error instanceof AccountBannedError || error instanceof MfaRequiredError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  const limited = await rateLimit({
    key: `ai:meeting:${userId}`,
    limit: 5,
    windowMs: 10 * 60_000,
  });
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many meeting requests. Try again in a few minutes." },
      { status: 429 },
    );
  }

  try {
    const body = await req.json();
    const { meetingId, projectId } = bodyParser.parse(body);

    const membership = await db.userToProject.findFirst({
      where: {
        userId,
        projectId,
        project: { deletedAt: null },
      },
    });
    if (!membership) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const meeting = await db.meeting.findFirst({
      where: { id: meetingId, projectId },
    });
    if (!meeting) {
      return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
    }

    if (meeting.status === "COMPLETED") {
      return NextResponse.json(
        { error: "Meeting already processed" },
        { status: 409 },
      );
    }

    const billing = await getUserBilling(userId);
    if (!planAllows(billing.entitlements.meetings)) {
      return NextResponse.json(
        { error: new PlanForbiddenError("Meetings", "Pro").message },
        { status: 403 },
      );
    }

    // Always use the stored URL — never trust client-supplied meetingUrl for SSRF.
    const meetingUrl = meeting.meetingUrl;
    if (!isAllowedMeetingUrl(meetingUrl)) {
      return NextResponse.json(
        { error: "Invalid meeting media URL" },
        { status: 400 },
      );
    }

    const staleBefore = new Date(Date.now() - MEETING_LOCK_MS);
    const claimed = await db.meeting.updateMany({
      where: {
        id: meetingId,
        projectId,
        status: { not: "COMPLETED" },
        OR: [
          { status: "FAILED" },
          { processingStartedAt: null },
          { processingStartedAt: { lt: staleBefore } },
        ],
      },
      data: { status: "PROCESSING", processingStartedAt: new Date() },
    });
    if (claimed.count === 0) {
      return NextResponse.json(
        { error: "This meeting is already being processed." },
        { status: 409 },
      );
    }

    let spentThisCall = false;
    try {
      if (!(await meetingChargeIsOpen(meetingId))) {
        await spendCredits({
          userId,
          amount: AI_CREDIT_COSTS.MEETING,
          reason: "MEETING",
          projectId,
          referenceId: meetingId,
        });
        spentThisCall = true;
      }

      const { summaries } = await processMeeting(meetingUrl);
      await db.issue.createMany({
        data: summaries.map((summary) => ({
          start: summary.start,
          end: summary.end,
          gist: summary.gist,
          headline: summary.headline,
          summary: summary.summary,
          meetingId,
        })),
      });
      const meetingName = summaries[0]?.headline;
      await db.meeting.update({
        where: { id: meetingId },
        data: {
          status: "COMPLETED",
          name: meetingName,
          processingStartedAt: null,
        },
      });
      void notifyMeetingFinished({
        meetingId,
        projectId,
        status: "COMPLETED",
        meetingName: meetingName ?? meeting.name,
        issueCount: summaries.length,
      });
      return NextResponse.json({ success: true }, { status: 200 });
    } catch (error) {
      await db.meeting.update({
        where: { id: meetingId },
        data: { status: "FAILED", processingStartedAt: null },
      });
      if (spentThisCall || (await meetingChargeIsOpen(meetingId))) {
        await refundCredits({
          userId,
          amount: AI_CREDIT_COSTS.MEETING,
          projectId,
          referenceId: meetingId,
        }).catch(() => undefined);
      }
      void notifyMeetingFinished({
        meetingId,
        projectId,
        status: "FAILED",
        meetingName: meeting.name,
        errorMessage:
          error instanceof Error ? error.message : "Meeting processing failed",
      });
      throw error;
    }
  } catch (error) {
    console.error(error);
    if (error instanceof InsufficientCreditsError) {
      return NextResponse.json({ error: error.message }, { status: 402 });
    }
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 },
    );
  }
}
