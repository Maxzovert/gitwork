import { sweepStaleIndexingJobs, sweepStaleMeetings } from "@/lib/job-sweep";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Fails indexing jobs and meetings that stopped reporting progress. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [indexing, meetings] = await Promise.all([
    sweepStaleIndexingJobs(),
    sweepStaleMeetings(),
  ]);

  return NextResponse.json({ ok: true, indexing, meetings });
}
