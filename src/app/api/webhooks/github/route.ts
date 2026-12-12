import { NextRequest, NextResponse } from "next/server";

import { ingestPushCommits } from "@/lib/github";
import { resolveProjectGithubToken } from "@/lib/github-auth";
import { isZeroSha } from "@/lib/github-diff";
import { startIndexingJobIfIdle } from "@/lib/github-loader";
import { branchFromPushRef } from "@/lib/github-url";
import {
  findProjectForPush,
  verifyGithubWebhookSignature,
  type GithubPushPayload,
} from "@/lib/github-webhook";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const payload = await req.text();
  const signature = req.headers.get("x-hub-signature-256");
  const event = req.headers.get("x-github-event");

  if (event === "ping") {
    return NextResponse.json({ ok: true, message: "pong" });
  }

  if (event !== "push") {
    return NextResponse.json({ ok: true, message: "ignored" });
  }

  let body: GithubPushPayload;
  try {
    body = JSON.parse(payload) as GithubPushPayload;
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const project = await findProjectForPush(body);
  if (!project?.webhookSecret) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  if (
    !verifyGithubWebhookSignature(payload, signature, project.webhookSecret)
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const pushedBranch = branchFromPushRef(body.ref);
  const trackedBranch = project.activeBranch ?? project.defaultBranch;

  if (body.deleted) {
    return NextResponse.json({
      ok: true,
      ingested: 0,
      deleted: true,
      branch: pushedBranch,
    });
  }

  try {
    const result = body.commits?.length
      ? await ingestPushCommits(project.id, body.commits)
      : { count: 0 };

    let reindexed = false;
    let mode: "FULL" | "INCREMENTAL" | null = null;

    if (pushedBranch && trackedBranch && pushedBranch === trackedBranch) {
      const githubToken = await resolveProjectGithubToken(project.id);
      const headSha = body.after ?? undefined;
      const baseSha = body.before ?? null;
      const useIncremental =
        !body.forced &&
        !body.created &&
        !isZeroSha(baseSha) &&
        Boolean(headSha) &&
        baseSha !== headSha;

      mode = useIncremental ? "INCREMENTAL" : "FULL";

      const job = await startIndexingJobIfIdle({
        projectId: project.id,
        githubUrl: project.githubUrl,
        branch: pushedBranch,
        githubToken: githubToken ?? undefined,
        preserveActiveBranch: true,
        mode,
        baseSha: useIncremental ? baseSha : null,
        headSha: headSha ?? null,
        queueIfBusy: headSha ?? null,
      });
      reindexed = Boolean(job);
    }

    return NextResponse.json({
      ok: true,
      ingested: result.count ?? body.commits?.length ?? 0,
      reindexed,
      mode,
      branch: pushedBranch,
    });
  } catch (error) {
    console.error("GitHub webhook ingest failed:", error);
    return NextResponse.json(
      { error: "Failed to ingest commits" },
      { status: 500 },
    );
  }
}
