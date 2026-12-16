import type { ReviewDepth } from "@/lib/plans";

/**
 * Pure helpers for single-PR analysis (no network or DB access).
 * The router fetches GitHub + DB context, then calls these to build the
 * model input and to normalise the model output.
 */

export type PatchFile = {
  filename: string;
  patch?: string | null;
};

export type AnalysisDepth = ReviewDepth;

/** Total characters of diff text sent to the model, per depth. */
export const PR_PATCH_BUDGET: Record<AnalysisDepth, number> = {
  basic: 4_000,
  limited: 8_000,
  full: 24_000,
};

const DEPTH_RANK: Record<AnalysisDepth, number> = {
  basic: 0,
  limited: 1,
  full: 2,
};

/** A richer cached review can satisfy a shallower request. The reverse cannot. */
export function cacheSatisfies(cachedDepth: string, requested: AnalysisDepth) {
  const cachedRank = DEPTH_RANK[cachedDepth as AnalysisDepth];
  if (cachedRank == null) return false;
  return cachedRank >= DEPTH_RANK[requested];
}

const PER_FILE_PATCH_CAP = 2_500;

const TEST_PATTERN = /(\.test\.|\.spec\.|__tests__\/|(^|\/)tests?\/)/i;
const SOURCE_EXT =
  /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rb|java|kt|rs|cs|php|vue|svelte)$/i;

export type PullRequestDeepInput = {
  depth: AnalysisDepth;
  title: string;
  body: string;
  filenames: string[];
  patchExcerpt: string;
  omittedPatchFiles: string[];
  affectedModules: Array<{ name: string; files: string[] }>;
  missingTestFiles: string[];
  fileSummaries: Array<{ filename: string; summary: string }>;
  recentCommits: string[];
  relatedFiles: Array<{ filename: string; summary: string; excerpt: string }>;
  allowedFiles: string[];
};

export type PullRequestDeepResult = {
  depth: AnalysisDepth;
  summary: string;
  affectedSystems: Array<{ name: string; files: string[]; why: string }>;
  regressionRisks: Array<{
    area: string;
    severity: "low" | "medium" | "high";
    why: string;
  }>;
  missingTests: string[];
  relatedHistory: string[];
  reviewerFocus: string[];
};

export function isTestFile(filename: string) {
  return TEST_PATTERN.test(filename);
}

export function isSourceFile(filename: string) {
  return SOURCE_EXT.test(filename) && !isTestFile(filename);
}

function fileStem(filename: string) {
  const base = filename.split("/").pop() ?? filename;
  return base
    .replace(/\.(test|spec)\./i, ".")
    .replace(/\.[^.]+$/, "")
    .toLowerCase();
}

/**
 * Source files changed in this PR that have no test file changed alongside
 * them (matched by file stem, e.g. `billing.ts` <-> `billing.test.ts`).
 */
export function findMissingTests(filenames: string[]) {
  const testStems = filenames.filter(isTestFile).map(fileStem);
  return filenames.filter((file) => {
    if (!isSourceFile(file)) return false;
    const stem = fileStem(file);
    if (stem.length < 3) return false;
    return !testStems.includes(stem);
  });
}

function directoryOf(path: string) {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

/** A changed file belongs to a module when it sits in the same directory as one of its key files. */
function fileInModuleScope(file: string, keyFile: string) {
  if (file === keyFile) return true;
  const dir = directoryOf(keyFile);
  return dir !== "" && file.startsWith(`${dir}/`);
}

function topFolder(path: string) {
  const index = path.indexOf("/");
  return index === -1 ? "(root)" : path.slice(0, index);
}

/**
 * Groups changed files by architecture module. Files that match no module
 * fall back to their top-level folder so every changed file is placed somewhere.
 */
export function groupFilesByModule(
  filenames: string[],
  modules: Array<{ name: string; keyFiles: string[] }>,
) {
  const groups = new Map<string, string[]>();
  for (const file of filenames) {
    const match = modules.find((mod) =>
      mod.keyFiles.some((key) => fileInModuleScope(file, key)),
    );
    const name = match ? match.name : `${topFolder(file)} (folder)`;
    const bucket = groups.get(name) ?? [];
    bucket.push(file);
    groups.set(name, bucket);
  }
  return [...groups.entries()]
    .map(([name, files]) => ({ name, files }))
    .sort((a, b) => b.files.length - a.files.length);
}

/**
 * Builds a diff excerpt within a character budget. Files that don't fit are
 * listed by name only so the model knows they exist.
 */
export function buildPatchExcerpt(files: PatchFile[], budget: number) {
  const parts: string[] = [];
  const omitted: string[] = [];
  let used = 0;

  for (const file of files) {
    if (!file.patch) {
      parts.push(`--- ${file.filename} (no textual patch: binary or too large)`);
      continue;
    }
    const remaining = budget - used;
    if (remaining <= 0) {
      omitted.push(file.filename);
      continue;
    }
    const cap = Math.min(PER_FILE_PATCH_CAP, remaining);
    const truncated = file.patch.length > cap;
    const body = truncated ? `${file.patch.slice(0, cap)}\n...[truncated]` : file.patch;
    used += Math.min(file.patch.length, cap);
    parts.push(`--- ${file.filename}\n${body}`);
  }

  return { text: parts.join("\n\n"), omitted };
}

export function buildPullRequestDeepInput(params: {
  depth: AnalysisDepth;
  title: string;
  body: string | null;
  files: PatchFile[];
  modules: Array<{ name: string; keyFiles: string[] }>;
  fileSummaries: Array<{ filename: string; summary: string }>;
  recentCommits: string[];
  relatedFiles?: Array<{ filename: string; summary: string; excerpt: string }>;
}): PullRequestDeepInput {
  const filenames = params.files.map((file) => file.filename);
  const patch = buildPatchExcerpt(params.files, PR_PATCH_BUDGET[params.depth]);
  const isFull = params.depth === "full";
  const relatedCap = params.depth === "full" ? 8 : params.depth === "limited" ? 6 : 4;
  const relatedFiles = (params.relatedFiles ?? []).slice(0, relatedCap);

  const allowedFiles = new Set<string>([
    ...filenames,
    ...params.modules.flatMap((mod) => mod.keyFiles),
    ...params.fileSummaries.map((item) => item.filename),
    ...relatedFiles.map((item) => item.filename),
  ]);

  return {
    depth: params.depth,
    title: params.title,
    body: (params.body ?? "").slice(0, 2_000),
    filenames: filenames.slice(0, 80),
    patchExcerpt: patch.text,
    omittedPatchFiles: patch.omitted,
    affectedModules: groupFilesByModule(filenames, params.modules),
    // Test-gap and history signals are Plus-only.
    missingTestFiles: isFull ? findMissingTests(filenames) : [],
    fileSummaries: params.fileSummaries.slice(0, 30),
    recentCommits: isFull ? params.recentCommits.slice(0, 15) : [],
    relatedFiles,
    allowedFiles: [...allowedFiles],
  };
}

const SEVERITIES = new Set(["low", "medium", "high"]);

/**
 * Clamps and sanitises model output: file paths must come from the allowed
 * list, sizes are capped, and Pro-depth results never include Plus-only sections.
 */
export function normalizePullRequestDeepResult(
  raw: Partial<PullRequestDeepResult>,
  input: PullRequestDeepInput,
): PullRequestDeepResult {
  const allowed = new Set(input.allowedFiles);
  const isFull = input.depth === "full";
  const asStrings = (value: unknown, max: number) =>
    Array.isArray(value)
      ? value.map((item) => String(item ?? "").trim()).filter(Boolean).slice(0, max)
      : [];

  const affectedSystems = Array.isArray(raw.affectedSystems)
    ? raw.affectedSystems.slice(0, 10).map((item) => ({
        name: String(item?.name || "module"),
        files: asStrings(item?.files, 6).filter((file) => allowed.has(file)),
        why: String(item?.why || ""),
      }))
    : [];

  const regressionRisks = Array.isArray(raw.regressionRisks)
    ? raw.regressionRisks.slice(0, 6).map((item) => ({
        area: String(item?.area || "area"),
        severity: (SEVERITIES.has(String(item?.severity))
          ? item?.severity
          : "low") as "low" | "medium" | "high",
        why: String(item?.why || ""),
      }))
    : [];

  return {
    depth: input.depth,
    summary: String(raw.summary ?? "").trim(),
    affectedSystems,
    regressionRisks,
    missingTests: isFull ? asStrings(raw.missingTests, 8) : [],
    relatedHistory: isFull ? asStrings(raw.relatedHistory, 5) : [],
    reviewerFocus: asStrings(raw.reviewerFocus, 5),
  };
}
