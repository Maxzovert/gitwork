import { db } from "@/server/db";
import { aiSummariesCommits } from "./gemini";
import {
  createGithubClient,
  fallbackOctokit,
  resolveProjectGithubToken,
} from "./github-auth";
import { parseGithubUrl } from "./github-url";
import type { GithubPushCommit } from "./github-webhook";

/** @deprecated Prefer createGithubClient / resolveProjectGithubToken */
export const octokit = fallbackOctokit;

export type CommitInput = {
  commitHash: string;
  commitMessage: string;
  commitAuthorName: string;
  commitAuthorAvatar: string;
  commitDate: string | Date;
};

export const getCommitHashes = async (
  githubUrl: string,
  githubToken?: string,
): Promise<CommitInput[]> => {
  const { owner, repo } = parseGithubUrl(githubUrl);
  const client = createGithubClient(githubToken);
  const { data } = await client.rest.repos.listCommits({
    owner,
    repo,
    per_page: 15,
  });
  const sortedCommits = data.sort(
    (a, b) =>
      new Date(b.commit.author?.date ?? 0).getTime() -
      new Date(a.commit.author?.date ?? 0).getTime(),
  );
  return sortedCommits.slice(0, 15).map((commit) => ({
    commitHash: commit.sha,
    commitMessage: commit.commit.message ?? "",
    commitAuthorName: commit.commit.author?.name ?? "",
    commitAuthorAvatar: commit.author?.avatar_url ?? "",
    commitDate: commit.commit.author?.date ?? new Date().toISOString(),
  }));
};

export async function ingestCommits(
  projectId: string,
  commits: CommitInput[],
) {
  await fetchProjectGithubUrl(projectId);
  const unprocessedCommits = await filterUnprocessedCommits(
    projectId,
    commits,
  );
  if (unprocessedCommits.length === 0) {
    return { count: 0, message: "No new commits to process" };
  }

  // Store the commit subject as a placeholder summary. AI summaries are
  // generated on demand from the dashboard (Summarize button).
  const result = await db.commit.createMany({
    data: unprocessedCommits.map((commit) => ({
      projectId,
      commitHash: commit.commitHash,
      commitMessage: commit.commitMessage,
      commitAuthorName: commit.commitAuthorName,
      commitAuthorAvatar: commit.commitAuthorAvatar,
      commitDate: new Date(commit.commitDate),
      summary: commit.commitMessage.split("\n")[0] ?? commit.commitMessage,
    })),
    skipDuplicates: true,
  });

  return result;
}

export function mapPushCommits(commits: GithubPushCommit[]): CommitInput[] {
  return commits.map((commit) => ({
    commitHash: commit.id,
    commitMessage: commit.message,
    commitAuthorName: commit.author.name,
    commitAuthorAvatar: "",
    commitDate: commit.timestamp,
  }));
}

export async function ingestPushCommits(
  projectId: string,
  commits: GithubPushCommit[],
) {
  return ingestCommits(projectId, mapPushCommits(commits));
}

/** One-time backfill when a project is created. */
export const pullCommits = async (
  projectId: string,
  githubToken?: string,
) => {
  const { githubUrl } = await fetchProjectGithubUrl(projectId);
  const token =
    githubToken ?? (await resolveProjectGithubToken(projectId));
  const commitHashes = await getCommitHashes(githubUrl, token);
  return ingestCommits(projectId, commitHashes);
};

function commitSubject(message: string) {
  return message.split("\n")[0]?.trim() || message;
}

/** True when `summary` looks like a real AI summary (not the placeholder subject). */
export function hasAiCommitSummary(summary: string, commitMessage: string) {
  const raw = summary?.trim() ?? "";
  const subject = commitSubject(commitMessage);
  if (!raw || raw === subject) return false;
  const lower = raw.toLowerCase();
  if (
    lower.includes("quota exceeded") ||
    lower.includes("summary unavailable") ||
    lower.includes("error processing")
  ) {
    return false;
  }
  return true;
}

/** On-demand AI summary for one commit; persists to `Commit.summary`. */
export async function summarizeProjectCommit(
  projectId: string,
  commitHash: string,
  githubToken?: string,
) {
  const commit = await db.commit.findUnique({
    where: {
      projectId_commitHash: { projectId, commitHash },
    },
  });
  if (!commit) {
    throw new Error("Commit not found");
  }

  if (hasAiCommitSummary(commit.summary, commit.commitMessage)) {
    return { summary: commit.summary, cached: true as const };
  }

  const { githubUrl } = await fetchProjectGithubUrl(projectId);
  const token =
    githubToken ?? (await resolveProjectGithubToken(projectId));
  const summary = await summariesCommits(githubUrl, commitHash, token);

  if (
    !summary ||
    summary.includes("quota exceeded") ||
    summary === "Error processing commit changes" ||
    summary === "Summary unavailable (Gemini quota exceeded)"
  ) {
    throw new Error(summary || "Failed to summarise commit");
  }

  await db.commit.updateMany({
    where: { projectId, commitHash },
    data: { summary },
  });

  return { summary, cached: false as const };
}

const COMMIT_DIFF_BUDGET = 7_000;
const COMMIT_PATCH_CAP = 900;

function compactCommitDiff(
  files: Array<{
    filename?: string;
    status?: string;
    patch?: string | null;
  }>,
) {
  if (!files.length) return "";
  const parts: string[] = [];
  let used = 0;
  for (const file of files) {
    const name = file.filename || "unknown";
    const status = file.status || "modified";
    const patch = (file.patch ?? "").slice(0, COMMIT_PATCH_CAP);
    const block = patch ? `${status} ${name}\n${patch}` : `${status} ${name}`;
    if (used > 0 && used + block.length > COMMIT_DIFF_BUDGET) {
      parts.push(`… ${files.length - parts.length} more files omitted`);
      break;
    }
    parts.push(block);
    used += block.length + 2;
  }
  return parts.join("\n\n");
}

export async function summariesCommits(
  githubUrl: string,
  commitHash: string,
  githubToken?: string,
) {
  try {
    const { owner, repo } = parseGithubUrl(githubUrl);
    const client = createGithubClient(githubToken);

    const { data } = await client.rest.repos.getCommit({
      owner,
      repo,
      ref: commitHash,
    });

    const diff = compactCommitDiff(data.files ?? []);

    if (!diff) {
      console.error(`No diff found for commit ${commitHash}`);
      return "No meaningful changes detected";
    }

    const summary = await aiSummariesCommits(diff);

    if (!summary || typeof summary !== "string" || summary.trim() === "") {
      console.error(`Invalid summary returned for commit ${commitHash}`);
      return "No meaningful changes detected";
    }

    return summary;
  } catch (error) {
    console.error(`Error processing commit ${commitHash}:`, error);
    return "Error processing commit changes";
  }
}

const fetchProjectGithubUrl = async (projectId: string) => {
  const project = await db.project.findUnique({
    where: {
      id: projectId,
    },
    select: {
      githubUrl: true,
    },
  });

  if (!project?.githubUrl) {
    throw new Error("Project has no github url");
  }
  return { project, githubUrl: project.githubUrl };
};

const filterUnprocessedCommits = async (
  projectId: string,
  commitHashes: CommitInput[],
) => {
  const processedCommits = await db.commit.findMany({
    where: {
      projectId,
    },
    select: {
      commitHash: true,
    },
  });
  const processed = new Set(processedCommits.map((commit) => commit.commitHash));
  return commitHashes.filter((commit) => !processed.has(commit.commitHash));
};
