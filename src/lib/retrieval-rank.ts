import type { RetrievalLevel } from "@/lib/plans";

export type RetrievalFile = {
  filename: string;
  sourcecode: string;
  summary: string;
  imports: string[];
  symbols: string[];
};

const RRF_K = 60;

const STOP_WORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
  "to", "of", "in", "on", "for", "with", "as", "by", "at", "from",
  "or", "and", "how", "what", "where", "when", "why", "which", "who",
  "does", "do", "did", "can", "could", "should", "would", "will",
  "this", "that", "these", "those", "it", "its", "my", "me", "we",
  "you", "your", "our", "please", "tell", "about", "working", "work",
  "works", "functionality", "code", "file", "files", "show", "find", "explain",
]);

export function extractSearchTerms(question: string): string[] {
  const tokens = question
    .toLowerCase()
    .replace(/[^a-z0-9_./+\-]+/g, " ")
    .split(/\s+/)
    .filter((term) => term.length >= 2 && !STOP_WORDS.has(term));
  return [...new Set(tokens)].slice(0, 6);
}

export function retrievalBudgets(level: RetrievalLevel, seedLimit: number) {
  if (level === "deep") {
    return { seedLimit, extraLimit: 8, hops: 2, candidateLimit: 20 };
  }
  if (level === "advanced") {
    return { seedLimit, extraLimit: 4, hops: 1, candidateLimit: 20 };
  }
  return { seedLimit, extraLimit: 0, hops: 0, candidateLimit: seedLimit };
}

export function reciprocalRankFusion(lists: RetrievalFile[][], limit: number) {
  const scores = new Map<string, { file: RetrievalFile; score: number }>();
  for (const list of lists) {
    list.forEach((file, index) => {
      const add = 1 / (RRF_K + index + 1);
      const prev = scores.get(file.filename);
      if (prev) prev.score += add;
      else scores.set(file.filename, { file, score: add });
    });
  }
  return [...scores.values()]
    .sort((a, b) => b.score - a.score || a.file.filename.localeCompare(b.file.filename))
    .slice(0, limit)
    .map((entry) => entry.file);
}

/** Vector hits stay first. At most two keyword hits are added, and only if they fit. */
export function mergeStandard(
  vectorHits: RetrievalFile[],
  keywordHits: RetrievalFile[],
  limit: number,
) {
  const out: RetrievalFile[] = [];
  const seen = new Set<string>();
  const keywordExtras = keywordHits.filter(
    (hit) => !vectorHits.some((vector) => vector.filename === hit.filename),
  );
  const reserved = Math.min(2, keywordExtras.length);
  const vectorBudget = Math.max(0, limit - reserved);

  for (const hit of vectorHits) {
    if (seen.has(hit.filename)) continue;
    if (out.length >= vectorBudget) break;
    seen.add(hit.filename);
    out.push(hit);
  }

  let extras = 0;
  for (const hit of keywordHits) {
    if (extras >= 2 || out.length >= limit) break;
    if (seen.has(hit.filename)) continue;
    seen.add(hit.filename);
    out.push(hit);
    extras++;
  }
  return out;
}

function normalizePath(path: string) {
  return path
    .replace(/\\/g, "/")
    .replace(/\.(tsx?|jsx?|mjs|cjs|py|go|rs|java|kt|php|vue|svelte)$/i, "")
    .replace(/\/index$/, "");
}

export function filesMatch(spec: string, filename: string) {
  return normalizePath(spec) === normalizePath(filename);
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentionsSymbol(source: string, symbol: string) {
  if (symbol.length < 3) return false;
  return new RegExp(`\\b${escapeRegExp(symbol)}\\b`).test(source);
}

export function expandFromSeeds(params: {
  seeds: RetrievalFile[];
  catalog: RetrievalFile[];
  hops: number;
  cap: number;
  includeSymbolCallers: boolean;
  architectureFiles: string[];
}) {
  if (params.cap <= 0 && !params.includeSymbolCallers && params.hops <= 0) {
    return [] as RetrievalFile[];
  }

  const byName = new Map<string, RetrievalFile>();
  for (const file of params.catalog) byName.set(file.filename, file);

  const selected = new Set(params.seeds.map((file) => file.filename));
  let frontier = [...params.seeds];

  for (let hop = 0; hop < params.hops; hop++) {
    const next: RetrievalFile[] = [];
    for (const file of params.catalog) {
      if (selected.has(file.filename)) continue;
      const importedByFrontier = frontier.some((seed) =>
        seed.imports.some((spec) => filesMatch(spec, file.filename)),
      );
      const importsFrontier = frontier.some((seed) =>
        file.imports.some((spec) => filesMatch(spec, seed.filename)),
      );
      if (!importedByFrontier && !importsFrontier) continue;
      selected.add(file.filename);
      next.push(file);
    }
    frontier = next;
    if (!next.length) break;
  }

  if (params.includeSymbolCallers) {
    const symbols = params.seeds.flatMap((file) => file.symbols);
    for (const file of params.catalog) {
      if (selected.has(file.filename)) continue;
      if (symbols.some((symbol) => mentionsSymbol(file.sourcecode, symbol))) {
        selected.add(file.filename);
      }
    }
  }

  for (const filename of params.architectureFiles) {
    const match = [...byName.values()].find((file) => filesMatch(filename, file.filename));
    if (match) selected.add(match.filename);
  }

  const extras: RetrievalFile[] = [];
  for (const filename of selected) {
    if (extras.length >= params.cap) break;
    if (params.seeds.some((seed) => seed.filename === filename)) continue;
    const file = byName.get(filename);
    if (!file) continue;
    extras.push(file);
  }
  return extras;
}

export async function composeRetrieval(params: {
  level: RetrievalLevel;
  vectorHits: RetrievalFile[];
  keywordHits: RetrievalFile[];
  catalog: RetrievalFile[];
  seedLimit: number;
  architectureFiles?: string[];
  rerank?: (hits: RetrievalFile[]) => Promise<RetrievalFile[] | null>;
}) {
  const budgets = retrievalBudgets(params.level, params.seedLimit);

  let seeds: RetrievalFile[];
  let rerankCalled = false;
  if (params.level === "standard") {
    seeds = mergeStandard(params.vectorHits, params.keywordHits, budgets.seedLimit);
  } else {
    const fused = reciprocalRankFusion(
      [params.vectorHits, params.keywordHits],
      budgets.candidateLimit,
    );
    let reranked: RetrievalFile[] | null = null;
    if (params.rerank) {
      rerankCalled = true;
      reranked = await params.rerank(fused);
    }
    seeds = (reranked ?? fused).slice(0, budgets.seedLimit);
  }

  const extras =
    params.level === "standard"
      ? []
      : expandFromSeeds({
          seeds,
          catalog: params.catalog,
          hops: budgets.hops,
          cap: budgets.extraLimit,
          includeSymbolCallers: params.level === "deep",
          architectureFiles:
            params.level === "deep" ? (params.architectureFiles ?? []) : [],
        });

  const seen = new Set<string>();
  const files: RetrievalFile[] = [];
  for (const file of [...seeds, ...extras]) {
    if (seen.has(file.filename)) continue;
    seen.add(file.filename);
    files.push(file);
  }

  return { files, rerankCalled };
}

export function excerptForRetrieval(
  source: string,
  level: RetrievalLevel,
  maxChars: number,
  terms: string[],
) {
  const truncated = (text: string) =>
    text.length <= maxChars ? text : `${text.slice(0, maxChars)}\n\n/* …truncated… */`;

  if (level === "standard" || source.length <= maxChars) {
    return truncated(source);
  }

  const lines = source.split("\n");
  const importLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("#") || trimmed.startsWith("/*") || trimmed.startsWith("*")) {
      if (importLines.length) importLines.push(line);
      continue;
    }
    if (
      /^(import\s|from\s+\S+\s+import|export\s+.*\sfrom\s|const\s+.*=\s*require\(|require\()/.test(trimmed) ||
      (importLines.length > 0 && /^(import|export|const|let|var|type|\{)/.test(trimmed))
    ) {
      importLines.push(line);
      if (importLines.length >= 30) break;
      continue;
    }
    break;
  }

  let focusStart = 0;
  const lower = source.toLowerCase();
  for (const term of terms) {
    if (term.length < 2) continue;
    const at = lower.indexOf(term.toLowerCase());
    if (at > 0) {
      focusStart = Math.max(0, at - 400);
      break;
    }
  }
  const importBlock = importLines.join("\n").trim();
  const focus = source.slice(focusStart, focusStart + maxChars);
  const combined = [importBlock, focus].filter(Boolean).join("\n\n");
  return truncated(combined);
}
