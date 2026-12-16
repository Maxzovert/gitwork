import { createGithubClient } from "@/lib/github-auth";
import { parseGithubUrl } from "@/lib/github-url";

const ZERO_SHA = "0000000000000000000000000000000000000000";
const MAX_INCREMENTAL_FILES = 40;
const LARGE_DIFF_THRESHOLD = 300;

export type BranchDiff = {
  added: string[];
  modified: string[];
  removed: string[];
  renamed: Array<{ from: string; to: string }>;
  truncated: boolean;
  status:
    | "ok"
    | "fallback_full"
    | "empty"
    | "too_large"
    | "zero_base"
    | "compare_failed";
  reason?: string;
};

export function isZeroSha(sha: string | null | undefined) {
  return !sha || sha === ZERO_SHA;
}

export async function diffBranchSince(params: {
  githubUrl: string;
  baseSha: string;
  headSha: string;
  githubToken?: string;
}): Promise<BranchDiff> {
  if (isZeroSha(params.baseSha)) {
    return {
      added: [],
      modified: [],
      removed: [],
      renamed: [],
      truncated: false,
      status: "zero_base",
      reason: "New branch or missing base SHA",
    };
  }

  if (params.baseSha === params.headSha) {
    return {
      added: [],
      modified: [],
      removed: [],
      renamed: [],
      truncated: false,
      status: "empty",
    };
  }

  const { owner, repo } = parseGithubUrl(params.githubUrl);
  const client = createGithubClient(params.githubToken);

  try {
    const { data } = await client.rest.repos.compareCommits({
      owner,
      repo,
      base: params.baseSha,
      head: params.headSha,
    });

    const files = data.files ?? [];
    const truncated =
      Boolean((data as { truncated?: boolean }).truncated) ||
      files.length >= LARGE_DIFF_THRESHOLD;

    if (truncated || files.length > LARGE_DIFF_THRESHOLD) {
      return {
        added: [],
        modified: [],
        removed: [],
        renamed: [],
        truncated: true,
        status: "too_large",
        reason: `Diff has ${files.length}+ files`,
      };
    }

    const added: string[] = [];
    const modified: string[] = [];
    const removed: string[] = [];
    const renamed: Array<{ from: string; to: string }> = [];

    for (const file of files) {
      const path = file.filename;
      if (!path) continue;

      if (file.status === "added") {
        added.push(path);
      } else if (file.status === "removed") {
        removed.push(path);
      } else if (file.status === "renamed" && file.previous_filename) {
        renamed.push({ from: file.previous_filename, to: path });
      } else {
        modified.push(path);
      }
    }

    return {
      added,
      modified,
      removed,
      renamed,
      truncated: false,
      status: "ok",
    };
  } catch (error) {
    return {
      added: [],
      modified: [],
      removed: [],
      renamed: [],
      truncated: false,
      status: "compare_failed",
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}

export async function fetchFileContentsAtRef(params: {
  githubUrl: string;
  ref: string;
  paths: string[];
  githubToken?: string;
}) {
  const { owner, repo } = parseGithubUrl(params.githubUrl);
  const client = createGithubClient(params.githubToken);
  const results = new Map<string, { content: string; sha: string | null }>();

  for (const path of params.paths) {
    try {
      const { data } = await client.rest.repos.getContent({
        owner,
        repo,
        path,
        ref: params.ref,
      });

      if (Array.isArray(data) || data.type !== "file" || !("content" in data)) {
        continue;
      }

      const encoding = data.encoding === "base64" ? "base64" : "utf8";
      const content =
        encoding === "base64"
          ? Buffer.from(data.content, "base64").toString("utf8")
          : String(data.content ?? "");

      results.set(path, { content, sha: data.sha ?? null });
    } catch (error) {
      console.warn(`Failed to fetch ${path}@${params.ref}:`, error);
    }
  }

  return results;
}

export function shouldFallbackToFull(diff: BranchDiff) {
  return (
    diff.status === "zero_base" ||
    diff.status === "too_large" ||
    diff.status === "compare_failed" ||
    diff.status === "fallback_full"
  );
}

export function countChangedPaths(diff: BranchDiff) {
  return (
    diff.added.length +
    diff.modified.length +
    diff.removed.length +
    diff.renamed.length
  );
}

export { MAX_INCREMENTAL_FILES };
