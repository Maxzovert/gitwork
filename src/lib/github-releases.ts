import { z } from "zod";

import { createGithubClient } from "@/lib/github-auth";
import { parseGithubUrl } from "@/lib/github-url";

/** Git-safe tag name: letters, digits, dots, dashes, underscores, slashes. */
export const releaseTagSchema = z
  .string()
  .trim()
  .min(1, "Tag name is required")
  .max(100)
  .regex(
    /^[A-Za-z0-9._/-]+$/,
    "Use letters, numbers, dots, dashes, underscores or slashes",
  )
  .refine((tag) => !tag.includes(".."), "Tag cannot contain '..'")
  .refine((tag) => !tag.startsWith("/") && !tag.endsWith("/"), "Tag cannot start or end with '/'");

export type RepoTag = {
  name: string;
  commitSha: string;
};

export type ChangelogCommit = {
  sha: string;
  message: string;
  author: string;
};

export type ChangelogPull = {
  number: number;
  title: string;
  url: string;
};

export type ChangelogDraft = {
  base: string;
  head: string;
  compareUrl: string;
  commits: ChangelogCommit[];
  pulls: ChangelogPull[];
  notes: string;
};

type GithubRequestError = { status?: number };

export async function listRepoTags(
  token: string,
  githubUrl: string,
): Promise<RepoTag[]> {
  const { owner, repo } = parseGithubUrl(githubUrl);
  const octokit = createGithubClient(token);

  const { data } = await octokit.rest.repos.listTags({
    owner,
    repo,
    per_page: 50,
  });

  return data.map((tag) => ({
    name: tag.name,
    commitSha: tag.commit.sha,
  }));
}

export async function buildChangelogBetweenRefs(params: {
  token: string;
  githubUrl: string;
  base: string;
  head: string;
}): Promise<Omit<ChangelogDraft, "notes">> {
  const { owner, repo, cleaned } = parseGithubUrl(params.githubUrl);
  const octokit = createGithubClient(params.token);

  const { data: comparison } = await octokit.rest.repos.compareCommits({
    owner,
    repo,
    base: params.base,
    head: params.head,
  });

  const commits: ChangelogCommit[] = (comparison.commits ?? [])
    .slice(-80)
    .map((commit) => ({
      sha: commit.sha.slice(0, 7),
      message: commit.commit.message.split("\n")[0] ?? commit.sha,
      author:
        commit.commit.author?.name ??
        commit.author?.login ??
        "unknown",
    }));

  const pulls: ChangelogPull[] = [];
  const seen = new Set<number>();

  for (const commit of comparison.commits ?? []) {
    const match = /\(#(\d+)\)/.exec(commit.commit.message);
    if (!match?.[1]) continue;
    const number = Number(match[1]);
    if (seen.has(number)) continue;
    seen.add(number);
    pulls.push({
      number,
      title: commit.commit.message.split("\n")[0] ?? `#${number}`,
      url: `${cleaned}/pull/${number}`,
    });
    if (pulls.length >= 40) break;
  }

  return {
    base: params.base,
    head: params.head,
    compareUrl: comparison.html_url,
    commits,
    pulls,
  };
}

/**
 * Points a new tag at `target` (branch, tag, or commit SHA).
 * Returns `created: false` when the tag already exists instead of throwing.
 */
async function createTagRef(
  octokit: ReturnType<typeof createGithubClient>,
  owner: string,
  repo: string,
  tag: string,
  target: string,
) {
  const { data: commit } = await octokit.rest.repos.getCommit({
    owner,
    repo,
    ref: target,
  });

  try {
    await octokit.rest.git.createRef({
      owner,
      repo,
      ref: `refs/tags/${tag}`,
      sha: commit.sha,
    });
    return { created: true as const, sha: commit.sha };
  } catch (error) {
    if ((error as GithubRequestError).status === 422) {
      return { created: false as const, sha: commit.sha };
    }
    throw error;
  }
}

/** Creates a tag on GitHub at `target`. Fails if the tag already exists. */
export async function createGithubTag(params: {
  token: string;
  githubUrl: string;
  tag: string;
  target: string;
}) {
  const { owner, repo, cleaned } = parseGithubUrl(params.githubUrl);
  const octokit = createGithubClient(params.token);

  const result = await createTagRef(
    octokit,
    owner,
    repo,
    params.tag,
    params.target,
  );
  if (!result.created) {
    throw new Error(`Tag "${params.tag}" already exists on GitHub.`);
  }

  return {
    tag: params.tag,
    sha: result.sha,
    url: `${cleaned}/tree/${params.tag}`,
  };
}

/**
 * Creates a draft release. If `target` is given, the tag is created at `target`
 * first when it does not exist yet, so the release always has a tag to point at.
 */
export async function createDraftRelease(params: {
  token: string;
  githubUrl: string;
  tag: string;
  name: string;
  body: string;
  target?: string;
}) {
  const { owner, repo } = parseGithubUrl(params.githubUrl);
  const octokit = createGithubClient(params.token);

  let tagCreated = false;
  if (params.target) {
    const tagResult = await createTagRef(
      octokit,
      owner,
      repo,
      params.tag,
      params.target,
    );
    tagCreated = tagResult.created;
  }

  const { data } = await octokit.rest.repos.createRelease({
    owner,
    repo,
    tag_name: params.tag,
    name: params.name,
    body: params.body,
    draft: true,
    generate_release_notes: false,
  });

  return {
    id: data.id,
    url: data.html_url,
    tagName: data.tag_name,
    tagCreated,
  };
}
