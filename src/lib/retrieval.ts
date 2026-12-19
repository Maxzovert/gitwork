import { jinaRerank } from "@/lib/ai/jina";
import { embeddingColumn } from "@/lib/embedding-provider";
import { embedForProvider, getProjectEmbeddingProvider } from "@/lib/embeddings";
import type { EmbeddingProviderId } from "@/lib/embedding-provider";
import type { RetrievalLevel } from "@/lib/plans";
import {
  composeRetrieval,
  extractSearchTerms,
  retrievalBudgets,
  type RetrievalFile,
} from "@/lib/retrieval-rank";
import { db } from "@/server/db";

const EXTENSIONS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".py", ".go"];

type Row = {
  filename: string;
  sourcecode: string;
  summary: string;
  imports: string[] | null;
  symbols: string[] | null;
};

function asFile(row: Row): RetrievalFile {
  return {
    filename: row.filename,
    sourcecode: row.sourcecode,
    summary: row.summary,
    imports: row.imports ?? [],
    symbols: row.symbols ?? [],
  };
}

function vectorLiteral(values: number[]) {
  if (values.some((value) => !Number.isFinite(value))) {
    throw new Error("Embedding contained a non-finite number");
  }
  return `[${values.map(Number).join(",")}]`;
}

function filenameCandidates(spec: string) {
  const out = new Set<string>([spec]);
  for (const ext of EXTENSIONS) {
    if (!ext) continue;
    out.add(`${spec}${ext}`);
    out.add(`${spec}/index${ext}`);
  }
  return [...out];
}

function importKeys(filename: string) {
  const stripped = filename
    .replace(/\.(tsx?|jsx?|mjs|cjs|py|go)$/i, "")
    .replace(/\/index$/, "");
  return [filename, stripped];
}

async function searchByVector(params: {
  projectId: string;
  branch: string | null;
  provider: EmbeddingProviderId;
  vector: number[];
  limit: number;
}) {
  const column = embeddingColumn(params.provider);
  const rows = (await db.$queryRawUnsafe(
    `
    SELECT "filename", "sourcecode", "summary", "imports", "symbols"
    FROM "SourceCodeEmbeddings"
    WHERE "projectId" = $1
      AND ($3::text IS NULL OR "branch" = $3)
      AND "${column}" IS NOT NULL
    ORDER BY "${column}" <=> $2::vector
    LIMIT $4
    `,
    params.projectId,
    vectorLiteral(params.vector),
    params.branch,
    params.limit,
  )) as Row[];
  return rows.map(asFile);
}

async function searchByKeywords(params: {
  projectId: string;
  branch: string | null;
  terms: string[];
  mode: "basic" | "full";
}) {
  if (!params.terms.length) return [] as RetrievalFile[];
  const clause =
    params.mode === "basic"
      ? `"filename" ILIKE $2 OR EXISTS (SELECT 1 FROM unnest("symbols") AS sym WHERE sym ILIKE $2)`
      : `"filename" ILIKE $2 OR "summary" ILIKE $2 OR "sourcecode" ILIKE $2 OR EXISTS (SELECT 1 FROM unnest("symbols") AS sym WHERE sym ILIKE $2)`;

  const rows: RetrievalFile[] = [];
  for (const term of params.terms) {
    const hits = (await db.$queryRawUnsafe(
      `
      SELECT "filename", "sourcecode", "summary", "imports", "symbols"
      FROM "SourceCodeEmbeddings"
      WHERE "projectId" = $1
        AND ($3::text IS NULL OR "branch" = $3)
        AND (${clause})
      LIMIT 10
      `,
      params.projectId,
      `%${term}%`,
      params.branch,
    )) as Row[];
    rows.push(...hits.map(asFile));
  }
  return rows;
}

async function loadNeighbors(params: {
  projectId: string;
  branch: string | null;
  seeds: RetrievalFile[];
}) {
  const filenames = new Set<string>();
  const importKeysForSeeds = new Set<string>();
  for (const seed of params.seeds) {
    for (const spec of seed.imports) {
      for (const candidate of filenameCandidates(spec)) filenames.add(candidate);
    }
    for (const key of importKeys(seed.filename)) importKeysForSeeds.add(key);
  }
  const or: Array<
    | { filename: { in: string[] } }
    | { imports: { hasSome: string[] } }
  > = [];
  if (filenames.size) {
    or.push({ filename: { in: [...filenames].slice(0, 200) } });
  }
  if (importKeysForSeeds.size) {
    or.push({ imports: { hasSome: [...importKeysForSeeds].slice(0, 200) } });
  }
  if (!or.length) return [] as RetrievalFile[];

  const rows = await db.sourceCodeEmbeddings.findMany({
    where: {
      projectId: params.projectId,
      ...(params.branch ? { branch: params.branch } : {}),
      OR: or,
    },
    select: {
      filename: true,
      sourcecode: true,
      summary: true,
      imports: true,
      symbols: true,
    },
    take: 80,
  });
  return rows.map(asFile);
}

async function loadSymbolCallers(params: {
  projectId: string;
  branch: string | null;
  seeds: RetrievalFile[];
}) {
  const symbols = [...new Set(params.seeds.flatMap((file) => file.symbols))]
    .filter((symbol) => symbol.length >= 3)
    .slice(0, 8);
  if (!symbols.length) return [] as RetrievalFile[];
  const patterns = symbols.map((symbol) => `%${symbol}%`);
  const rows = (await db.$queryRawUnsafe(
    `
    SELECT "filename", "sourcecode", "summary", "imports", "symbols"
    FROM "SourceCodeEmbeddings"
    WHERE "projectId" = $1
      AND ($2::text IS NULL OR "branch" = $2)
      AND "sourcecode" ILIKE ANY($3::text[])
    LIMIT 40
    `,
    params.projectId,
    params.branch,
    patterns,
  )) as Row[];
  return rows.map(asFile);
}

async function loadNamedFiles(params: {
  projectId: string;
  branch: string | null;
  filenames: string[];
}) {
  if (!params.filenames.length) return [] as RetrievalFile[];
  const rows = await db.sourceCodeEmbeddings.findMany({
    where: {
      projectId: params.projectId,
      ...(params.branch ? { branch: params.branch } : {}),
      filename: { in: params.filenames.slice(0, 40) },
    },
    select: {
      filename: true,
      sourcecode: true,
      summary: true,
      imports: true,
      symbols: true,
    },
  });
  return rows.map(asFile);
}

function dedupe(files: RetrievalFile[]) {
  const seen = new Set<string>();
  const out: RetrievalFile[] = [];
  for (const file of files) {
    if (seen.has(file.filename)) continue;
    seen.add(file.filename);
    out.push(file);
  }
  return out;
}

export async function retrieveCode(params: {
  projectId: string;
  branch?: string | null;
  query: string;
  level: RetrievalLevel;
  seedLimit: number;
  architectureFiles?: string[];
}): Promise<RetrievalFile[]> {
  const branch = params.branch ?? null;
  const provider = await getProjectEmbeddingProvider(params.projectId);
  const budgets = retrievalBudgets(params.level, params.seedLimit);
  const vector = await embedForProvider(provider, params.query, "query");
  const terms = extractSearchTerms(params.query);

  const [vectorHits, keywordHits] = await Promise.all([
    searchByVector({
      projectId: params.projectId,
      branch,
      provider,
      vector,
      limit: budgets.candidateLimit,
    }),
    searchByKeywords({
      projectId: params.projectId,
      branch,
      terms,
      mode: params.level === "standard" ? "basic" : "full",
    }),
  ]);

  let catalog = dedupe([...vectorHits, ...keywordHits]);
  if (params.level !== "standard" && catalog.length) {
    let frontier = catalog;
    for (let hop = 0; hop < budgets.hops; hop++) {
      const neighbors = await loadNeighbors({
        projectId: params.projectId,
        branch,
        seeds: frontier,
      });
      catalog = dedupe([...catalog, ...neighbors]);
      frontier = neighbors;
      if (!neighbors.length) break;
    }
    if (params.level === "deep") {
      const [callers, architecture] = await Promise.all([
        loadSymbolCallers({
          projectId: params.projectId,
          branch,
          seeds: catalog.slice(0, params.seedLimit),
        }),
        loadNamedFiles({
          projectId: params.projectId,
          branch,
          filenames: params.architectureFiles ?? [],
        }),
      ]);
      catalog = dedupe([...catalog, ...callers, ...architecture]);
    }
  }

  const composed = await composeRetrieval({
    level: params.level,
    vectorHits,
    keywordHits,
    catalog,
    seedLimit: params.seedLimit,
    architectureFiles: params.architectureFiles,
    rerank:
      params.level === "standard"
        ? undefined
        : async (hits) => {
            try {
              const documents = hits.map(
                (hit) =>
                  `${hit.filename}\n${hit.summary}\n${hit.sourcecode.slice(0, 1_200)}`,
              );
              const order = await jinaRerank(params.query, documents);
              const ranked = order
                .map((index) => hits[index])
                .filter((hit): hit is RetrievalFile => Boolean(hit));
              return ranked.length ? ranked : null;
            } catch (error) {
              console.warn("Rerank unavailable, using fused order", error);
              return null;
            }
          },
  });

  return composed.files;
}
