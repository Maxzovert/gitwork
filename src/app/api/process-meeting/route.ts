import { processMeeting } from "@/lib/assembly";
import { getSessionUser } from "@/lib/auth0";
import {
  AI_CREDIT_COSTS,
  InsufficientCreditsError,
  refundCredits,
  spendCredits,
} from "@/lib/credits";
import { notifyMeetingFinished } from "@/lib/notifications";
import { PlanForbiddenError, getPlanEntitlements, planAllows } from "@/lib/plans";
import { AccountBannedError, assertUserNotBanned } from "@/lib/user-access";
import { db } from "@/server/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const bodyParser = z.object({
  meetingUrl: z.string().url().optional(),
  projectId: z.string().min(1),
  meetingId: z.string().min(1),
});

function isAllowedMeetingUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
    const isCloudinaryHost =
      host === "res.cloudinary.com" || host.endsWith(".res.cloudinary.com");
    if (!isCloudinaryHost) return false;
    if (!cloud) return process.env.NODE_ENV !== "production";
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments[0] === cloud;
  } catch {
    return false;
  }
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
  } catch (error) {
    if (error instanceof AccountBannedError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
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

    const actor = await db.user.findUnique({
      where: { id: userId },
      select: { plan: true },
    });
    if (!planAllows(getPlanEntitlements(actor?.plan).meetings)) {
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

    await spendCredits({
      userId,
      amount: AI_CREDIT_COSTS.MEETING,
      reason: "MEETING",
      projectId,
      referenceId: meetingId,
    });

    try {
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
      await refundCredits({
        userId,
        amount: AI_CREDIT_COSTS.MEETING,
        projectId,
        referenceId: meetingId,
      }).catch(() => undefined);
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
