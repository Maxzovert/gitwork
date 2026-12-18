import { createHash } from "crypto";
import { GithubRepoLoader } from "@langchain/community/document_loaders/web/github";
import dotenv from "dotenv";
import { Document } from "@langchain/core/documents";
import { extractCodeGraph } from "@/lib/code-graph";
import { voyageEmbedMany } from "@/lib/ai/voyage";
import {
  embedForProvider,
  ensureProjectEmbeddingProvider,
  getProjectEmbeddingProvider,
  saveEmbedding,
} from "@/lib/embeddings";
import type { EmbeddingProviderId } from "@/lib/embedding-provider";
import { refundIndexChargeOnce, sweepStaleIndexingJobs } from "@/lib/job-sweep";
import { summariseCode } from "./gemini";
import { db, withDbRetry } from "@/server/db";
import {
  indexCost,
  resolveBillingUserId,
  resolveProjectOwnerPlan,
  spendCredits,
} from "@/lib/credits";
import { getPlanEntitlements } from "@/lib/plans";
import {
  MAX_INCREMENTAL_FILES,
  countChangedPaths,
  diffBranchSince,
  fetchFileContentsAtRef,
  isZeroSha,
  shouldFallbackToFull,
} from "@/lib/github-diff";
import { createGithubClient } from "./github-auth";
import { parseGithubUrl } from "./github-url";
import { notifyIndexingJobFinished } from "@/lib/notifications";

dotenv.config();

/** Fallback when plan cannot be resolved. Prefer `maxFilesForProject`. */
export const MAX_FILES_TO_INDEX = 100;
const DEFAULT_DELAY_BETWEEN_FILES_MS = 450;

async function maxFilesForProject(projectId: string) {
  const plan = await resolveProjectOwnerPlan(projectId);
  return getPlanEntitlements(plan).maxFilesPerProject;
}

async function indexDelayMsForProject(projectId: string) {
  const plan = await resolveProjectOwnerPlan(projectId);
  return getPlanEntitlements(plan).indexDelayMs;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function indexingFailureMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (
    /closed the connection|P1017|Can't reach database|Connection terminated/i.test(
      message,
    )
  ) {
    return "The database connection dropped during indexing. Start the index again.";
  }
  return message;
}

async function pauseBetweenIndexFiles(projectId?: string | null) {
  const ms = projectId
    ? await indexDelayMsForProject(projectId)
    : DEFAULT_DELAY_BETWEEN_FILES_MS;
  if (ms > 0) await sleep(ms);
}

function activityLabel(verb: "Fetching" | "Indexing", names: string[]) {
  const first = names[0] ?? "files";
  if (names.length <= 1) return `${verb} ${first}`;
  return `${verb} ${first} and ${names.length - 1} more`;
}

async function indexingPace(projectId: string) {
  const plan = await resolveProjectOwnerPlan(projectId);
  const delayMs = getPlanEntitlements(plan).indexDelayMs;
  const concurrency = plan === "PRO" ? 4 : plan === "BASIC" ? 3 : 1;
  return { delayMs, concurrency };
}

const IGNORE_PATHS = [
  "node_modules",
  "dist",
  "build",
  ".next",
  ".git",
  "coverage",
  "vendor",
  "*.lock",
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lockb",
  "*.min.js",
  "*.min.css",
  "*.map",
  "*.svg",
  "*.png",
  "*.jpg",
  "*.jpeg",
  "*.gif",
  "*.webp",
  "*.ico",
  "*.woff",
  "*.woff2",
  "*.ttf",
  "*.eot",
  "*.pdf",
  "*.mp4",
  "*.mp3",
];

const isSourceExtension = (path: string) =>
  /\.(ts|tsx|js|jsx|py|go|rs|java|kt|cs|rb|php|c|cpp|h|hpp|vue|svelte|prisma|sql|graphql|gql)$/i.test(
    path,
  );

const isNoiseFile = (path: string) => {
  const base = path.split("/").pop() ?? path;
  return (
    /\.config\.(ts|js|mjs|cjs)$/i.test(base) ||
    /^(next\.config|postcss\.config|tailwind\.config|eslint\.config|vitest\.config|vite\.config|jest\.config|prettier\.config|prisma\.config)/i.test(
      base,
    ) ||
    /^(package\.json|tsconfig.*\.json|components\.json|vercel\.json|\.eslintrc.*|\.prettierrc.*|\.gitignore|\.env.*)$/i.test(
      base,
    ) ||
    /\.(md|mdx|txt|yml|yaml|toml|lock)$/i.test(base) ||
    /^(LICENSE|CHANGELOG|AGENTS|CLAUDE|DESIGN)/i.test(base)
  );
};

const isAppPath = (path: string) =>
  /(^|\/)(src|app|lib|components|pages|server|features|modules|api)\//i.test(
    path,
  );

export function isIndexablePath(path: string) {
  if (!path || path.includes("..")) return false;
  const lowered = path.replace(/\\/g, "/");
  for (const ignore of IGNORE_PATHS) {
    if (ignore.includes("*")) {
      const re = new RegExp(
        `^${ignore.replace(/\./g, "\\.").replace(/\*/g, ".*")}$`,
        "i",
      );
      const base = lowered.split("/").pop() ?? lowered;
      if (re.test(base) || re.test(lowered)) return false;
    } else if (
      lowered === ignore ||
      lowered.startsWith(`${ignore}/`) ||
      lowered.includes(`/${ignore}/`)
    ) {
      return false;
    }
  }
  return isSourceExtension(lowered) && !isNoiseFile(lowered);
}

/** Prefer real application source; skip configs/docs that pollute RAG. */
const pickFilesToIndex = (docs: Document[], maxFiles = MAX_FILES_TO_INDEX) => {
  const scored = docs
    .map((doc) => {
      const path = String(doc.metadata.source ?? "");
      let score = 100;
      if (!isIndexablePath(path)) score += 1000;
      if (isAppPath(path)) score -= 50;
      if (path.includes("test") || path.includes("spec")) score += 20;
      // Prefer non-empty code
      if ((doc.pageContent?.length ?? 0) < 40) score += 200;
      // Keep export/download helpers in the index — common Q&A targets
      if (
        /\b(csv|export|download|xlsx|spreadsheet)\b/i.test(doc.pageContent) ||
        /export|csv|download/i.test(path)
      ) {
        score -= 40;
      }
      if (/\.(prisma|graphql|gql)$/i.test(path)) score -= 70;
      if (/\.sql$/i.test(path) && /schema/i.test(path)) score -= 40;
      return { doc, path, score };
    })
    .filter(({ score }) => score < 1000)
    .sort((a, b) => a.score - b.score);

  const picked = scored.slice(0, maxFiles).map((s) => s.doc);
  console.log(
    `Selected ${picked.length}/${maxFiles} source files (from ${docs.length} loaded). Top:`,
    picked.slice(0, 8).map((d) => d.metadata.source),
  );
  return picked;
};

function getGithubClient(githubToken?: string) {
  return createGithubClient(githubToken);
}

const getDefaultBranch = async (githubUrl: string, githubToken?: string) => {
  const { owner, repo } = parseGithubUrl(githubUrl);
  const client = getGithubClient(githubToken);
  const { data } = await client.rest.repos.get({ owner, repo });
  return data.default_branch;
};

async function getBranchHeadSha(
  githubUrl: string,
  branch: string,
  githubToken?: string,
) {
  const { owner, repo } = parseGithubUrl(githubUrl);
  const client = getGithubClient(githubToken);
  const { data } = await client.rest.repos.getBranch({
    owner,
    repo,
    branch,
  });
  return data.commit.sha;
}

export async function listGithubBranches(
  githubUrl: string,
  githubToken?: string,
) {
  const { owner, repo } = parseGithubUrl(githubUrl);
  const client = getGithubClient(githubToken);
  const [repoData, branches] = await Promise.all([
    client.rest.repos.get({ owner, repo }),
    client.paginate(client.rest.repos.listBranches, {
      owner,
      repo,
      per_page: 100,
    }),
  ]);

  return {
    defaultBranch: repoData.data.default_branch,
    branches: branches.map((branch) => branch.name),
  };
}

/** Gemini 768-d helper. New indexes pass the project provider into saveEmbedding. */
export async function saveSummaryEmbedding(
  id: string,
  embedding: number[],
) {
  await saveEmbedding(id, "GEMINI", embedding);
}

/** Embed filename + summary + code snippet so symbols like csv/export are searchable. */
function retrievalText(filename: string, summary: string, sourcecode = "") {
  const snippet = sourcecode.slice(0, 2500);
  return `File: ${filename}\n\nSummary: ${summary}\n\nCode:\n${snippet}`;
}

async function embedForRetrieval(
  filename: string,
  summary: string,
  sourcecode = "",
  provider: EmbeddingProviderId = "GEMINI",
) {
  return embedForProvider(
    provider,
    retrievalText(filename, summary, sourcecode),
    "document",
  );
}

/**
 * Voyage's free key allows 3 requests a minute and 10K tokens a minute.
 * Several files share one request so the indexer stays near that ceiling
 * instead of waiting once per file.
 */
class VoyageEmbedBuffer {
  failed = 0;
  private staged: { id: string; text: string }[] = [];

  async add(id: string, text: string) {
    this.staged.push({ id, text });
    const tokens = this.staged.reduce(
      (sum, item) => sum + Math.ceil(item.text.length / 4),
      0,
    );
    if (tokens >= 2_800 || this.staged.length >= 64) await this.flush();
  }

  async flush() {
    if (!this.staged.length) return;
    const batch = this.staged.splice(0, this.staged.length);
    try {
      const vectors = await voyageEmbedMany(
        batch.map((item) => item.text),
        "document",
      );
      await Promise.all(
        batch.map((item, index) =>
          withDbRetry(() =>
            saveEmbedding(item.id, "VOYAGE", vectors[index] ?? []),
          ),
        ),
      );
    } catch (error) {
      this.failed += batch.length;
      console.error(`Voyage batch of ${batch.length} files failed:`, error);
    }
  }
}

/** Fill the project's embedding column for rows that were stored with NULL vectors. */
export async function backfillNullEmbeddings(projectId: string, limit?: number) {
  const provider = await getProjectEmbeddingProvider(projectId);
  const column = provider === "VOYAGE" ? "voyageEmbeddings" : "summaryEmbeddings";
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { activeBranch: true, defaultBranch: true },
  });
  const branch = project?.activeBranch ?? project?.defaultBranch;
  const capped = limit && limit > 0 ? Math.floor(limit) : null;

  const nullRows = (await db.$queryRawUnsafe(
    `SELECT id, filename, summary, sourcecode
     FROM "SourceCodeEmbeddings"
     WHERE "projectId" = $1
       AND ($2::text IS NULL OR "branch" = $2)
       AND "${column}" IS NULL
     ${capped ? "LIMIT $3" : ""}`,
    projectId,
    branch ?? null,
    ...(capped ? [capped] : []),
  )) as Array<{
    id: string;
    filename: string;
    summary: string;
    sourcecode: string;
  }>;

  if (!nullRows.length) {
    console.log(`No null embeddings to backfill for project ${projectId}`);
    return 0;
  }

  console.log(
    `Backfilling ${nullRows.length} null embeddings for project ${projectId}`,
  );

  let filled = 0;
  if (provider === "VOYAGE") {
    const buffer = new VoyageEmbedBuffer();
    for (const row of nullRows) {
      await buffer.add(
        row.id,
        retrievalText(row.filename, row.summary, row.sourcecode),
      );
    }
    await buffer.flush();
    filled = nullRows.length - buffer.failed;
    console.log(
      `Backfilled ${filled}/${nullRows.length} embeddings for project ${projectId}`,
    );
    return filled;
  }

  for (let i = 0; i < nullRows.length; i++) {
    const row = nullRows[i]!;
    try {
      const embedding = await embedForRetrieval(
        row.filename,
        row.summary,
        row.sourcecode,
        provider,
      );
      await saveEmbedding(row.id, provider, embedding);
      filled++;
      console.log(
        `Backfilled ${i + 1}/${nullRows.length}: ${row.filename}`,
      );
    } catch (error) {
      console.error(`Failed to backfill embedding for ${row.id}:`, error);
    }

    if (i < nullRows.length - 1) {
      await pauseBetweenIndexFiles(projectId);
    }
  }

  return filled;
}

export const loadGithubRepo = async (
  githubUrl: string,
  branch: string,
  githubToken?: string,
) => {
  const token = githubToken || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GitHub token is required");

  const { cleaned } = parseGithubUrl(githubUrl);
  console.log(`Loading GitHub repo ${cleaned} on branch ${branch}`);

  const loader = new GithubRepoLoader(cleaned, {
    accessToken: token,
    branch,
    ignoreFiles: [
      "package-lock.json",
      "yarn.lock",
      "pnpm-lock.yaml",
      "bun.lockb",
    ],
    ignorePaths: IGNORE_PATHS,
    recursive: true,
    unknown: "warn",
    maxConcurrency: 5,
  });

  const docs = await loader.load();
  console.log(`GithubRepoLoader returned ${docs.length} documents`);
  return docs;
};

function hashContent(content: string) {
  return createHash("sha256").update(content).digest("hex");
}

async function processFileForIndexing(params: {
  projectId: string;
  branch: string;
  doc: Document;
  provider: EmbeddingProviderId;
  voyageBuffer?: VoyageEmbedBuffer;
}) {
  const { projectId, branch, doc, provider, voyageBuffer } = params;
  const filename = String(doc.metadata.source ?? "unknown");
  const sourcecode = JSON.parse(JSON.stringify(doc.pageContent)) as string;
  const summary = await summariseCode(doc);
  const graph = extractCodeGraph(filename, sourcecode);
  const contentHash = hashContent(sourcecode);
  const blobSha =
    typeof doc.metadata.sha === "string"
      ? doc.metadata.sha
      : typeof doc.metadata.oid === "string"
        ? doc.metadata.oid
        : null;

  const row = await withDbRetry(() =>
    db.sourceCodeEmbeddings.upsert({
      where: {
        projectId_branch_filename: {
          projectId,
          branch,
          filename,
        },
      },
      update: {
        summary,
        sourcecode,
        contentHash,
        blobSha,
        indexedAt: new Date(),
        imports: graph.imports,
        symbols: graph.symbols,
      },
      create: {
        projectId,
        branch,
        filename,
        summary,
        sourcecode,
        contentHash,
        blobSha,
        imports: graph.imports,
        symbols: graph.symbols,
      },
    }),
  );

  const text = retrievalText(filename, summary, sourcecode);
  if (provider === "VOYAGE" && voyageBuffer) {
    await voyageBuffer.add(row.id, text);
    return { filename, contentHash };
  }

  const embedding = await embedForProvider(provider, text, "document");
  await withDbRetry(() => saveEmbedding(row.id, provider, embedding));
  return { filename, contentHash };
}

async function updateJobProgress(
  jobId: string,
  data: {
    totalFiles?: number;
    processedFiles?: number;
    failedFiles?: number;
    addedFiles?: number;
    modifiedFiles?: number;
    removedFiles?: number;
    status?: "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
    errorMessage?: string | null;
    statusDetail?: string | null;
    finishedAt?: Date | null;
    commitSha?: string | null;
    baseSha?: string | null;
  },
) {
  // A sweeper may already have failed this job. Don't revive it.
  const updated = await withDbRetry(() =>
    db.indexingJob.updateMany({
      where: { id: jobId, status: { in: ["QUEUED", "PROCESSING"] } },
      data,
    }),
  );
  if (updated.count === 0) return false;

  if (data.status === "COMPLETED" || data.status === "FAILED") {
    const job = await db.indexingJob.findUnique({
      where: { id: jobId },
      select: { id: true, projectId: true },
    });
    if (!job) return false;
    void notifyIndexingJobFinished({
      jobId: job.id,
      projectId: job.projectId,
      status: data.status,
    });
  }
  return true;
}

async function indexingJobIsOpen(jobId: string) {
  const job = await withDbRetry(() =>
    db.indexingJob.findUnique({
      where: { id: jobId },
      select: { status: true },
    }),
  );
  return job?.status === "QUEUED" || job?.status === "PROCESSING";
}

async function upsertBranchIndexState(params: {
  projectId: string;
  branch: string;
  lastIndexedCommitSha?: string | null;
  pendingIndexSha?: string | null;
  clearPending?: boolean;
}) {
  const existing = await db.branchIndexState.findUnique({
    where: {
      projectId_branch: {
        projectId: params.projectId,
        branch: params.branch,
      },
    },
  });

  const data = {
    lastIndexedCommitSha:
      params.lastIndexedCommitSha === undefined
        ? existing?.lastIndexedCommitSha
        : params.lastIndexedCommitSha,
    pendingIndexSha: params.clearPending
      ? null
      : params.pendingIndexSha === undefined
        ? existing?.pendingIndexSha
        : params.pendingIndexSha,
    lastIndexedAt: params.lastIndexedCommitSha
      ? new Date()
      : existing?.lastIndexedAt,
  };

  return db.branchIndexState.upsert({
    where: {
      projectId_branch: {
        projectId: params.projectId,
        branch: params.branch,
      },
    },
    create: {
      projectId: params.projectId,
      branch: params.branch,
      lastIndexedCommitSha: params.lastIndexedCommitSha ?? null,
      pendingIndexSha: params.clearPending
        ? null
        : (params.pendingIndexSha ?? null),
      lastIndexedAt: params.lastIndexedCommitSha ? new Date() : null,
    },
    update: data,
  });
}

export async function queuePendingIndexSha(params: {
  projectId: string;
  branch: string;
  pendingIndexSha: string;
}) {
  await upsertBranchIndexState({
    projectId: params.projectId,
    branch: params.branch,
    pendingIndexSha: params.pendingIndexSha,
  });
}

async function chargeIndexingCredits(params: {
  projectId: string;
  fileCount: number;
  jobId: string;
  triggeredByUserId?: string | null;
}) {
  const amount = indexCost(params.fileCount);
  if (amount <= 0) return { userId: null as string | null, spent: 0 };

  const userId = await resolveBillingUserId(
    params.projectId,
    params.triggeredByUserId,
  );
  if (!userId) return { userId: null, spent: 0 };

  await spendCredits({
    userId,
    amount,
    reason: "INDEX",
    projectId: params.projectId,
    referenceId: params.jobId,
  });
  return { userId, spent: amount };
}

async function finalizeBranchIndex(params: {
  projectId: string;
  branch: string;
  commitSha: string;
  preserveActiveBranch?: boolean;
}) {
  await upsertBranchIndexState({
    projectId: params.projectId,
    branch: params.branch,
    lastIndexedCommitSha: params.commitSha,
    clearPending: true,
  });

  await db.project.update({
    where: { id: params.projectId },
    data: {
      ...(params.preserveActiveBranch ? {} : { activeBranch: params.branch }),
      lastIndexedAt: new Date(),
      lastIndexedCommitSha: params.commitSha,
    },
  });
}

async function maybeStartPendingFollowUp(params: {
  projectId: string;
  githubUrl: string;
  branch: string;
  githubToken?: string;
  triggeredByUserId?: string | null;
  preserveActiveBranch?: boolean;
}) {
  const state = await db.branchIndexState.findUnique({
    where: {
      projectId_branch: {
        projectId: params.projectId,
        branch: params.branch,
      },
    },
  });

  const pending = state?.pendingIndexSha;
  const base = state?.lastIndexedCommitSha;
  if (!pending || !base || pending === base) return;

  await upsertBranchIndexState({
    projectId: params.projectId,
    branch: params.branch,
    clearPending: true,
  });

  await startIndexingJob({
    projectId: params.projectId,
    githubUrl: params.githubUrl,
    branch: params.branch,
    githubToken: params.githubToken,
    triggeredByUserId: params.triggeredByUserId ?? undefined,
    preserveActiveBranch: params.preserveActiveBranch,
    mode: "INCREMENTAL",
    baseSha: base,
    headSha: pending,
  });
}

export async function runIndexingJob(
  jobId: string,
  projectId: string,
  githubUrl: string,
  branch: string,
  githubToken?: string,
  options?: {
    preserveActiveBranch?: boolean;
    triggeredByUserId?: string | null;
  },
) {
  const started = await updateJobProgress(jobId, {
    status: "PROCESSING",
    errorMessage: null,
  });
  if (!started) return;

  try {
    const fetching = await updateJobProgress(jobId, {
      statusDetail: "Fetching repository",
    });
    if (!fetching) return;

    const [docs, commitSha, existingRows] = await Promise.all([
      loadGithubRepo(githubUrl, branch, githubToken),
      getBranchHeadSha(githubUrl, branch, githubToken),
      db.sourceCodeEmbeddings.findMany({
        where: { projectId, branch },
        select: {
          id: true,
          filename: true,
          contentHash: true,
        },
      }),
    ]);

    const maxFiles = await maxFilesForProject(projectId);
    const filesToIndex = pickFilesToIndex(docs, maxFiles);
    if (!(await indexingJobIsOpen(jobId))) return;
    await chargeIndexingCredits({
      projectId,
      fileCount: filesToIndex.length,
      jobId,
      triggeredByUserId: options?.triggeredByUserId,
    });

    await updateJobProgress(jobId, {
      totalFiles: filesToIndex.length,
      commitSha,
    });

    const existingByFilename = new Map(
      existingRows.map((row) => [row.filename, row]),
    );
    const selectedFilenames = new Set(
      filesToIndex.map((doc) => String(doc.metadata.source ?? "unknown")),
    );

    let processedFiles = 0;
    let failedFiles = 0;
    let modifiedFiles = 0;
    const provider = await ensureProjectEmbeddingProvider(projectId);
    const pace = await indexingPace(projectId);
    const voyageBuffer =
      provider === "VOYAGE" ? new VoyageEmbedBuffer() : undefined;
    const collectVoyageFailures = async () => {
      if (!voyageBuffer) return;
      await voyageBuffer.flush();
      failedFiles += voyageBuffer.failed;
      voyageBuffer.failed = 0;
    };

    for (let index = 0; index < filesToIndex.length; ) {
      if (!(await indexingJobIsOpen(jobId))) {
        await collectVoyageFailures();
        return;
      }
      const batch = filesToIndex.slice(index, index + pace.concurrency);
      const names = batch.map((doc) => String(doc.metadata.source ?? "unknown"));
      const marked = await updateJobProgress(jobId, {
        statusDetail: activityLabel("Indexing", names),
      });
      if (!marked) {
        await collectVoyageFailures();
        return;
      }

      await Promise.all(
        batch.map(async (doc) => {
          const filename = String(doc.metadata.source ?? "unknown");
          const sourcecode = String(doc.pageContent ?? "");
          const contentHash = hashContent(sourcecode);
          const existing = existingByFilename.get(filename);

          try {
            if (existing?.contentHash !== contentHash) {
              await processFileForIndexing({
                projectId,
                branch,
                doc,
                provider,
                voyageBuffer,
              });
              modifiedFiles++;
            }
          } catch (error) {
            failedFiles++;
            console.error(`Skipping ${filename} due to indexing error:`, error);
          }

          processedFiles++;
        }),
      );

      const stillOpen = await updateJobProgress(jobId, {
        processedFiles,
        failedFiles,
        modifiedFiles,
        statusDetail: activityLabel("Indexing", names),
      });
      if (!stillOpen) {
        await collectVoyageFailures();
        return;
      }

      index += batch.length;
      if (pace.delayMs > 0 && index < filesToIndex.length) {
        await sleep(pace.delayMs);
      }
    }

    await collectVoyageFailures();
    if (!(await indexingJobIsOpen(jobId))) return;

    const removedFiles = existingRows
      .filter((row) => !selectedFilenames.has(row.filename))
      .map((row) => row.filename);

    if (removedFiles.length) {
      await db.sourceCodeEmbeddings.deleteMany({
        where: {
          projectId,
          branch,
          filename: { in: removedFiles },
        },
      });
    }

    await finalizeBranchIndex({
      projectId,
      branch,
      commitSha,
      preserveActiveBranch: options?.preserveActiveBranch,
    });

    await backfillNullEmbeddings(projectId);

    await updateJobProgress(jobId, {
      status: failedFiles > 0 ? "FAILED" : "COMPLETED",
      failedFiles,
      processedFiles,
      removedFiles: removedFiles.length,
      modifiedFiles,
      finishedAt: new Date(),
      errorMessage:
        failedFiles > 0
          ? `${failedFiles} file(s) failed during indexing`
          : null,
      statusDetail: null,
      commitSha,
    });

    await maybeStartPendingFollowUp({
      projectId,
      githubUrl,
      branch,
      githubToken,
      triggeredByUserId: options?.triggeredByUserId,
      preserveActiveBranch: options?.preserveActiveBranch,
    });
  } catch (error) {
    console.error("Indexing job failed:", error);
    await refundIndexChargeOnce(jobId, projectId).catch(() => undefined);
    await updateJobProgress(jobId, {
      status: "FAILED",
      finishedAt: new Date(),
      errorMessage: indexingFailureMessage(error),
      statusDetail: null,
    }).catch(() => undefined);
  }
}

export async function runIncrementalIndexingJob(
  jobId: string,
  projectId: string,
  githubUrl: string,
  branch: string,
  baseSha: string,
  headSha: string,
  githubToken?: string,
  options?: {
    preserveActiveBranch?: boolean;
    triggeredByUserId?: string | null;
  },
) {
  const started = await updateJobProgress(jobId, {
    status: "PROCESSING",
    errorMessage: null,
    baseSha,
    commitSha: headSha,
    statusDetail: "Fetching changes",
  });
  if (!started) return;


  try {
    const diff = await diffBranchSince({
      githubUrl,
      baseSha,
      headSha,
      githubToken,
    });

    if (shouldFallbackToFull(diff)) {
      console.warn(
        `Incremental indexing falling back to full: ${diff.status} ${diff.reason ?? ""}`,
      );
      await db.indexingJob.update({
        where: { id: jobId },
        data: { mode: "FULL" },
      });
      await runIndexingJob(jobId, projectId, githubUrl, branch, githubToken, options);
      return;
    }

    if (diff.status === "empty" || countChangedPaths(diff) === 0) {
      await finalizeBranchIndex({
        projectId,
        branch,
        commitSha: headSha,
        preserveActiveBranch: options?.preserveActiveBranch,
      });
      await updateJobProgress(jobId, {
        status: "COMPLETED",
        totalFiles: 0,
        processedFiles: 0,
        finishedAt: new Date(),
        commitSha: headSha,
        statusDetail: null,
      });
      return;
    }

    const existingCount = await db.sourceCodeEmbeddings.count({
      where: { projectId, branch },
    });
    const existingRows = await db.sourceCodeEmbeddings.findMany({
      where: { projectId, branch },
      select: { filename: true, contentHash: true },
    });
    const existingByFilename = new Map(
      existingRows.map((row) => [row.filename, row]),
    );

    const removedPaths = [
      ...diff.removed.filter(isIndexablePath),
      ...diff.renamed.map((r) => r.from).filter(isIndexablePath),
    ];

    const upsertCandidates = [
      ...diff.added,
      ...diff.modified,
      ...diff.renamed.map((r) => r.to),
    ]
      .filter(isIndexablePath)
      .filter((path, index, arr) => arr.indexOf(path) === index);

    if (upsertCandidates.length > MAX_INCREMENTAL_FILES) {
      console.warn(
        `Incremental change set too large (${upsertCandidates.length}); falling back to full`,
      );
      await db.indexingJob.update({
        where: { id: jobId },
        data: { mode: "FULL" },
      });
      await runIndexingJob(jobId, projectId, githubUrl, branch, githubToken, options);
      return;
    }

    const maxFiles = await maxFilesForProject(projectId);
    // Do not grow past the plan file cap for brand-new paths.
    let remainingNewSlots = Math.max(0, maxFiles - existingCount);
    const pathsToFetch = upsertCandidates.filter((path) => {
      if (existingByFilename.has(path)) return true;
      if (remainingNewSlots <= 0) return false;
      remainingNewSlots -= 1;
      return true;
    });

    if (!(await indexingJobIsOpen(jobId))) return;
    await chargeIndexingCredits({
      projectId,
      fileCount: pathsToFetch.length,
      jobId,
      triggeredByUserId: options?.triggeredByUserId,
    });

    await updateJobProgress(jobId, {
      totalFiles: pathsToFetch.length + removedPaths.length,
      addedFiles: diff.added.filter(isIndexablePath).length,
      modifiedFiles: diff.modified.filter(isIndexablePath).length,
      removedFiles: removedPaths.length,
      commitSha: headSha,
      baseSha,
    });

    if (removedPaths.length) {
      await db.sourceCodeEmbeddings.deleteMany({
        where: {
          projectId,
          branch,
          filename: { in: removedPaths },
        },
      });
    }

    let processedFiles = 0;
    let failedFiles = 0;
    let modifiedFiles = 0;
    let addedFiles = 0;
    const provider = await ensureProjectEmbeddingProvider(projectId);
    const pace = await indexingPace(projectId);
    const voyageBuffer =
      provider === "VOYAGE" ? new VoyageEmbedBuffer() : undefined;
    const collectVoyageFailures = async () => {
      if (!voyageBuffer) return;
      await voyageBuffer.flush();
      failedFiles += voyageBuffer.failed;
      voyageBuffer.failed = 0;
    };

    for (let index = 0; index < pathsToFetch.length; ) {
      if (!(await indexingJobIsOpen(jobId))) {
        await collectVoyageFailures();
        return;
      }
      const batch = pathsToFetch.slice(index, index + pace.concurrency);
      const fetching = await updateJobProgress(jobId, {
        statusDetail: activityLabel("Fetching", batch),
      });
      if (!fetching) {
        await collectVoyageFailures();
        return;
      }

      const fetched = await Promise.all(
        batch.map(async (filename) => {
          const map = await fetchFileContentsAtRef({
            githubUrl,
            ref: headSha,
            paths: [filename],
            githubToken,
          });
          return { filename, file: map.get(filename) ?? null };
        }),
      );

      const indexing = await updateJobProgress(jobId, {
        statusDetail: activityLabel("Indexing", batch),
      });
      if (!indexing) {
        await collectVoyageFailures();
        return;
      }

      await Promise.all(
        fetched.map(async ({ filename, file }) => {
          if (!file) {
            failedFiles++;
            processedFiles++;
            return;
          }

          const contentHash = hashContent(file.content);
          const existing = existingByFilename.get(filename);
          const isNew = !existing;

          try {
            if (existing?.contentHash !== contentHash) {
              const doc = new Document({
                pageContent: file.content,
                metadata: { source: filename, sha: file.sha },
              });
              await processFileForIndexing({
                projectId,
                branch,
                doc,
                provider,
                voyageBuffer,
              });
              if (isNew) addedFiles++;
              else modifiedFiles++;
            }
          } catch (error) {
            failedFiles++;
            console.error(`Incremental skip ${filename}:`, error);
          }

          processedFiles++;
        }),
      );

      const stillOpen = await updateJobProgress(jobId, {
        processedFiles,
        failedFiles,
        addedFiles,
        modifiedFiles,
        statusDetail: activityLabel("Indexing", batch),
      });
      if (!stillOpen) {
        await collectVoyageFailures();
        return;
      }

      index += batch.length;
      if (pace.delayMs > 0 && index < pathsToFetch.length) {
        await sleep(pace.delayMs);
      }
    }

    await collectVoyageFailures();
    if (!(await indexingJobIsOpen(jobId))) return;

    await finalizeBranchIndex({
      projectId,
      branch,
      commitSha: headSha,
      preserveActiveBranch: options?.preserveActiveBranch,
    });

    await backfillNullEmbeddings(projectId);

    await updateJobProgress(jobId, {
      status: failedFiles > 0 ? "FAILED" : "COMPLETED",
      failedFiles,
      processedFiles,
      addedFiles,
      modifiedFiles,
      removedFiles: removedPaths.length,
      finishedAt: new Date(),
      errorMessage:
        failedFiles > 0
          ? `${failedFiles} file(s) failed during incremental indexing`
          : null,
      statusDetail: null,
      commitSha: headSha,
      baseSha,
    });

    await maybeStartPendingFollowUp({
      projectId,
      githubUrl,
      branch,
      githubToken,
      triggeredByUserId: options?.triggeredByUserId,
      preserveActiveBranch: options?.preserveActiveBranch,
    });
  } catch (error) {
    console.error("Incremental indexing failed:", error);
    await refundIndexChargeOnce(jobId, projectId).catch(() => undefined);
    await updateJobProgress(jobId, {
      status: "FAILED",
      finishedAt: new Date(),
      errorMessage: indexingFailureMessage(error),
      statusDetail: null,
    }).catch(() => undefined);
  }
}

async function scheduleIndexing(task: () => Promise<void>) {
  const run = () => {
    void task().catch((error) => console.error("indexing job failed", error));
  };
  try {
    const { after } = await import("next/server");
    after(run);
  } catch (error) {
    console.warn("after() unavailable, running indexing in-process", error);
    run();
  }
}

async function claimIndexingJob(params: {
  projectId: string;
  githubUrl: string;
  branch?: string;
  githubToken?: string;
  triggeredByUserId?: string;
  /** When true, do not overwrite project.activeBranch (e.g. webhook reindex). */
  preserveActiveBranch?: boolean;
  mode?: "FULL" | "INCREMENTAL";
  baseSha?: string | null;
  headSha?: string | null;
  /** When a job is already running, queue this SHA for a follow-up incremental run. */
  queueIfBusy?: string | null;
}) {
  await sweepStaleIndexingJobs(params.projectId);

  const defaultBranch = await getDefaultBranch(
    params.githubUrl,
    params.githubToken,
  );
  const branch = params.branch || defaultBranch;
  const mode = params.mode ?? "FULL";

  await db.project.update({
    where: { id: params.projectId },
    data: {
      defaultBranch,
      ...(params.preserveActiveBranch ? {} : { activeBranch: branch }),
    },
  });

  let baseSha = params.baseSha ?? null;
  if (mode === "INCREMENTAL" && !baseSha) {
    const state = await db.branchIndexState.findUnique({
      where: {
        projectId_branch: { projectId: params.projectId, branch },
      },
    });
    baseSha =
      state?.lastIndexedCommitSha ??
      (
        await db.project.findUnique({
          where: { id: params.projectId },
          select: { lastIndexedCommitSha: true },
        })
      )?.lastIndexedCommitSha ??
      null;
  }

  const headSha =
    params.headSha ??
    (await getBranchHeadSha(params.githubUrl, branch, params.githubToken));

  const useIncremental =
    mode === "INCREMENTAL" && baseSha && !isZeroSha(baseSha) && baseSha !== headSha;

  const claimed = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${params.projectId}))`;
    const active = await tx.indexingJob.findFirst({
      where: {
        projectId: params.projectId,
        status: { in: ["QUEUED", "PROCESSING"] },
      },
    });
    if (active) return { job: active, created: false as const };

    const job = await tx.indexingJob.create({
      data: {
        projectId: params.projectId,
        branch,
        triggeredByUserId: params.triggeredByUserId,
        status: "QUEUED",
        mode: useIncremental ? "INCREMENTAL" : "FULL",
        baseSha: useIncremental ? baseSha : null,
        commitSha: headSha,
      },
    });
    return { job, created: true as const };
  });

  if (!claimed.created) {
    if (params.queueIfBusy) {
      await queuePendingIndexSha({
        projectId: params.projectId,
        branch,
        pendingIndexSha: params.queueIfBusy,
      });
    }
    return { job: claimed.job, created: false as const };
  }

  const runOptions = {
    preserveActiveBranch: params.preserveActiveBranch,
    triggeredByUserId: params.triggeredByUserId,
  };
  const job = claimed.job;

  if (useIncremental && baseSha) {
    scheduleIndexing(() =>
      runIncrementalIndexingJob(
        job.id,
        params.projectId,
        params.githubUrl,
        branch,
        baseSha,
        headSha,
        params.githubToken,
        runOptions,
      ),
    );
  } else {
    scheduleIndexing(() =>
      runIndexingJob(
        job.id,
        params.projectId,
        params.githubUrl,
        branch,
        params.githubToken,
        runOptions,
      ),
    );
  }

  return { job, created: true as const };
}

/** Stop the running index. The worker exits on its next file, and the charge is refunded once. */
export async function cancelIndexingJob(projectId: string) {
  const job = await db.indexingJob.findFirst({
    where: {
      projectId,
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    orderBy: { createdAt: "desc" },
    select: { id: true, projectId: true },
  });
  if (!job) return null;

  const updated = await db.indexingJob.updateMany({
    where: { id: job.id, status: { in: ["QUEUED", "PROCESSING"] } },
    data: {
      status: "FAILED",
      finishedAt: new Date(),
      errorMessage: "Indexing was stopped.",
    },
  });
  if (updated.count === 0) return null;

  await refundIndexChargeOnce(job.id, job.projectId).catch((error) => {
    console.error(`Failed to refund stopped indexing job ${job.id}:`, error);
  });
  void notifyIndexingJobFinished({
    jobId: job.id,
    projectId: job.projectId,
    status: "FAILED",
  });
  return job.id;
}

export async function startIndexingJob(
  params: Parameters<typeof claimIndexingJob>[0],
) {
  const { job } = await claimIndexingJob(params);
  return job;
}

export async function hasActiveIndexingJob(projectId: string) {
  const job = await db.indexingJob.findFirst({
    where: {
      projectId,
      status: { in: ["QUEUED", "PROCESSING"] },
    },
    select: { id: true },
  });
  return Boolean(job);
}

/**
 * Start indexing only when no QUEUED/PROCESSING job exists for the project.
 * Returns null when a job is already running (the SHA is queued for follow-up).
 */
export async function startIndexingJobIfIdle(
  params: Parameters<typeof claimIndexingJob>[0],
) {
  const { job, created } = await claimIndexingJob(params);
  return created ? job : null;
}

export async function getLatestIndexingJob(projectId: string) {
  return await db.indexingJob.findFirst({
    where: { projectId },
    orderBy: { createdAt: "desc" },
  });
}

export async function countEmbeddingsForBranch(
  projectId: string,
  branch: string,
) {
  return await db.sourceCodeEmbeddings.count({
    where: { projectId, branch },
  });
}
