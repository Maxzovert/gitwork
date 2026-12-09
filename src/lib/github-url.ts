const GITHUB_HOSTS = new Set(["github.com", "www.github.com"]);
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  "api.github.com",
  "raw.githubusercontent.com",
  "codeload.github.com",
  "objects.githubusercontent.com",
]);

export function parseGithubUrl(githubUrl: string) {
  const cleaned = canonicalizeGithubRepoUrl(githubUrl);
  const { pathname } = new URL(cleaned);
  const [owner, repo] = pathname.split("/").filter(Boolean);
  if (!owner || !repo) {
    throw new Error("Invalid github url");
  }
  return { owner, repo, cleaned };
}

/** Strict server-side GitHub repo URL: https, github.com, owner/repo only. */
export function canonicalizeGithubRepoUrl(githubUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(githubUrl.trim());
  } catch {
    // Allow owner/repo shorthand from trusted UI paths only after normalizing.
    const trimmed = githubUrl.trim().replace(/\.git$/, "").replace(/\/$/, "");
    if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
      parsed = new URL(`https://github.com/${trimmed}`);
    } else {
      throw new Error("Invalid github url");
    }
  }

  if (parsed.protocol !== "https:") {
    throw new Error("GitHub URL must use https");
  }
  const host = parsed.hostname.toLowerCase();
  if (!GITHUB_HOSTS.has(host)) {
    throw new Error("GitHub URL must be on github.com");
  }
  if (parsed.username || parsed.password) {
    throw new Error("GitHub URL must not include credentials");
  }
  if (parsed.port) {
    throw new Error("GitHub URL must not include a port");
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length !== 2) {
    throw new Error("GitHub URL must be https://github.com/owner/repo");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("GitHub URL must not include query or fragment");
  }
  const owner = parts[0]!;
  const rawRepo = parts[1]!;
  const repo = rawRepo.replace(/\.git$/i, "");
  const nameRe = /^[A-Za-z0-9_.-]+$/;
  if (
    !nameRe.test(owner) ||
    !nameRe.test(repo) ||
    owner === "." ||
    repo === "." ||
    owner.includes("..") ||
    repo.includes("..")
  ) {
    throw new Error("Invalid GitHub owner/repo");
  }

  return `https://github.com/${owner}/${repo}`;
}

export function normalizeGithubRepoUrl(githubUrl: string) {
  return canonicalizeGithubRepoUrl(githubUrl).toLowerCase();
}

export function repoUrlsMatch(a: string, b: string) {
  try {
    return normalizeGithubRepoUrl(a) === normalizeGithubRepoUrl(b);
  } catch {
    return false;
  }
}

export function isAllowedGithubDownloadUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    return ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function getAppUrl() {
  if (process.env.APP_URL) {
    return process.env.APP_URL.replace(/\/$/, "");
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "http://localhost:3000";
}

function encodePathSegments(path: string) {
  return path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function githubBlobUrl(
  cleanedRepoUrl: string,
  branch: string,
  path: string,
) {
  const ref = encodeURIComponent(branch || "HEAD");
  const filePath = encodePathSegments(path);
  return `${cleanedRepoUrl}/blob/${ref}/${filePath}`;
}

export function githubCommitUrl(cleanedRepoUrl: string, sha: string) {
  return `${cleanedRepoUrl}/commit/${encodeURIComponent(sha)}`;
}

export function githubCompareUrl(
  cleanedRepoUrl: string,
  base: string,
  head: string,
) {
  return `${cleanedRepoUrl}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`;
}

export function githubPullUrl(cleanedRepoUrl: string, number: number) {
  return `${cleanedRepoUrl}/pull/${number}`;
}

export function githubNewIssueUrl(
  cleanedRepoUrl: string,
  params?: { title?: string; body?: string },
) {
  const search = new URLSearchParams();
  if (params?.title) search.set("title", params.title);
  if (params?.body) search.set("body", params.body);
  const query = search.toString();
  return `${cleanedRepoUrl}/issues/new${query ? `?${query}` : ""}`;
}

export function branchFromPushRef(ref: string) {
  if (ref.startsWith("refs/heads/")) {
    return ref.slice("refs/heads/".length);
  }
  return null;
}
