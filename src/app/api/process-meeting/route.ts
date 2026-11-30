import { processMeeting } from "@/lib/assembly";
import { getSessionUser } from "@/lib/auth0";
import {
  CREDIT_COSTS,
  InsufficientCreditsError,
  refundCredits,
  spendCredits,
} from "@/lib/credits";
import { db } from "@/server/db";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

const bodyParser = z.object({
  meetingUrl: z.string(),
  projectId: z.string(),
  meetingId: z.string(),
});

export const maxDuration = 300; //5 mins
export async function POST(req: NextRequest) {
  const sessionUser = await getSessionUser();
  const userId = sessionUser?.userId;

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const { meetingUrl, meetingId, projectId } = bodyParser.parse(body);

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

    await spendCredits({
      userId,
      amount: CREDIT_COSTS.MEETING,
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
      await db.meeting.update({
        where: { id: meetingId },
        data: {
          status: "COMPLETED",
          name: summaries[0]?.headline,
        },
      });
      return NextResponse.json({ success: true }, { status: 200 });
    } catch (error) {
      await refundCredits({
        userId,
        amount: CREDIT_COSTS.MEETING,
        projectId,
        referenceId: meetingId,
      }).catch(() => undefined);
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
