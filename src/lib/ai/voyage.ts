import { recordGeminiUsage } from "@/lib/gemini-usage";
import { voyageEmbedModelId, voyageRerankModelId } from "@/lib/ai/model-chain";
import { VOYAGE_EMBED_DIMS } from "@/lib/embedding-provider";

const VOYAGE_URL = "https://api.voyageai.com/v1";
/** Unpaid Voyage accounts are capped at 3 requests per minute. */
const UNPAID_GAP_MS = 22_000;
const UNPAID_WINDOW_MS = 60_000;

type VoyageUsage = { total_tokens?: number };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let voyageQueue: Promise<void> = Promise.resolve();
let voyageGapMs = 0;
let warnedUnpaidLimit = false;

function scheduleVoyage<T>(task: () => Promise<T>): Promise<T> {
  const run = voyageQueue.then(async () => {
    if (voyageGapMs > 0) await sleep(voyageGapMs);
    return task();
  });
  voyageQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function isUnpaidRateLimit(status: number, detail: string) {
  return (
    status === 429 &&
    /reduced rate limits|3 RPM|payment method/i.test(detail)
  );
}

async function voyagePost<T>(path: string, body: unknown): Promise<T> {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) {
    throw new Error("401 VOYAGE_API_KEY is not set");
  }

  return scheduleVoyage(async () => {
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const response = await fetch(`${VOYAGE_URL}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        return (await response.json()) as T;
      }

      const detail = await response.text();
      const unpaid = isUnpaidRateLimit(response.status, detail);
      const rateLimited = response.status === 429;
      if (!rateLimited || attempt === maxAttempts - 1) {
        throw new Error(`Voyage ${response.status}: ${detail.slice(0, 300)}`);
      }

      if (unpaid) {
        if (!warnedUnpaidLimit) {
          warnedUnpaidLimit = true;
          console.warn(
            "Voyage is limited to 3 requests per minute until a payment method is added. Indexing will slow down so files are not skipped.",
          );
        }
        voyageGapMs = UNPAID_GAP_MS;
      }

      const waitMs = unpaid
        ? UNPAID_WINDOW_MS
        : Math.min(30_000, 2_000 * 2 ** attempt);
      console.warn(
        `Voyage rate limited, retrying in ${Math.ceil(waitMs / 1000)}s`,
      );
      await sleep(waitMs);
    }

    throw new Error("Voyage request failed");
  });
}

/** Stay under the unpaid 10K tokens/minute cap when sending 3 requests. */
const MAX_BATCH_TOKENS = 2_800;
const MAX_BATCH_INPUTS = 64;

function estimateTokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 4));
}

function chunkEmbedTexts(texts: string[]) {
  const chunks: string[][] = [];
  let current: string[] = [];
  let tokens = 0;
  for (const text of texts) {
    const cost = estimateTokens(text);
    const full =
      current.length > 0 &&
      (current.length >= MAX_BATCH_INPUTS || tokens + cost > MAX_BATCH_TOKENS);
    if (full) {
      chunks.push(current);
      current = [];
      tokens = 0;
    }
    current.push(text);
    tokens += cost;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** One Voyage request can carry many files. The free cap is per request, not per file. */
export async function voyageEmbedMany(
  texts: string[],
  inputType: "query" | "document",
): Promise<number[][]> {
  if (!texts.length) return [];
  const model = voyageEmbedModelId();
  const vectors: number[][] = [];

  for (const chunk of chunkEmbedTexts(texts)) {
    try {
      const result = await voyagePost<{
        data?: Array<{ embedding?: number[] }>;
        usage?: VoyageUsage;
      }>("/embeddings", {
        input: chunk,
        model,
        input_type: inputType,
        output_dimension: VOYAGE_EMBED_DIMS,
      });
      const batch = (result.data ?? []).map((item) => item.embedding ?? []);
      if (
        batch.length !== chunk.length ||
        batch.some((embedding) => embedding.length !== VOYAGE_EMBED_DIMS)
      ) {
        throw new Error(
          `Voyage embeddings returned ${batch.length} vectors for ${chunk.length} inputs`,
        );
      }
      const promptTokens =
        result.usage?.total_tokens ??
        chunk.reduce((sum, text) => sum + estimateTokens(text), 0);
      await recordGeminiUsage({
        model,
        purpose: "embedding",
        promptTokens,
        outputTokens: 0,
        totalTokens: promptTokens,
        estimated: result.usage?.total_tokens == null,
        ok: true,
      });
      vectors.push(...batch);
    } catch (error) {
      await recordGeminiUsage({
        model,
        purpose: "embedding",
        promptTokens: 0,
        outputTokens: 0,
        estimated: true,
        ok: false,
      });
      throw error;
    }
  }

  return vectors;
}

export async function voyageEmbed(
  text: string,
  inputType: "query" | "document",
): Promise<number[]> {
  const [embedding] = await voyageEmbedMany([text], inputType);
  if (!embedding) throw new Error("Voyage embeddings returned no vector");
  return embedding;
}

export async function voyageRerank(
  query: string,
  documents: string[],
): Promise<number[]> {
  if (!documents.length) return [];
  const model = voyageRerankModelId();
  try {
    const result = await voyagePost<{
      data?: Array<{ index?: number; relevance_score?: number }>;
      usage?: VoyageUsage;
    }>("/rerank", {
      query,
      documents,
      model,
    });
    const ranked = [...(result.data ?? [])].sort(
      (a, b) => (b.relevance_score ?? 0) - (a.relevance_score ?? 0),
    );
    const promptTokens =
      result.usage?.total_tokens ??
      Math.max(1, Math.ceil((query.length + documents.join("").length) / 4));
    await recordGeminiUsage({
      model,
      purpose: "rerank",
      promptTokens,
      outputTokens: 0,
      totalTokens: promptTokens,
      estimated: result.usage?.total_tokens == null,
      ok: true,
    });
    return ranked
      .map((item) => item.index)
      .filter((index): index is number => typeof index === "number");
  } catch (error) {
    await recordGeminiUsage({
      model,
      purpose: "rerank",
      promptTokens: 0,
      outputTokens: 0,
      estimated: true,
      ok: false,
    });
    throw error;
  }
}
