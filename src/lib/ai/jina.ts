import { recordGeminiUsage } from "@/lib/gemini-usage";
import { jinaEmbedModelId, jinaRerankModelId } from "@/lib/ai/model-chain";
import { JINA_EMBED_DIMS } from "@/lib/embedding-provider";

const JINA_URL = "https://api.jina.ai/v1";

type JinaUsage = { total_tokens?: number; prompt_tokens?: number };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function jinaPost<T>(path: string, body: unknown): Promise<T> {
  const apiKey = process.env.JINA_API_KEY;
  if (!apiKey) {
    throw new Error("401 JINA_API_KEY is not set");
  }

  const maxAttempts = 4;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const response = await fetch(`${JINA_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (response.ok) return (await response.json()) as T;

    const detail = await response.text();
    const rateLimited = response.status === 429;
    if (!rateLimited || attempt === maxAttempts - 1) {
      throw new Error(`Jina ${response.status}: ${detail.slice(0, 300)}`);
    }
    const waitMs = Math.min(30_000, 2_000 * 2 ** attempt);
    console.warn(`Jina rate limited, retrying in ${Math.ceil(waitMs / 1000)}s`);
    await sleep(waitMs);
  }

  throw new Error("Jina request failed");
}

function estimateTokens(text: string) {
  return Math.max(1, Math.ceil(text.length / 4));
}

/** One request can carry many files. Chunk so a single failure stays small. */
const MAX_BATCH_INPUTS = 32;

function chunkTexts(texts: string[]) {
  const chunks: string[][] = [];
  for (let index = 0; index < texts.length; index += MAX_BATCH_INPUTS) {
    chunks.push(texts.slice(index, index + MAX_BATCH_INPUTS));
  }
  return chunks;
}

export async function jinaEmbedMany(
  texts: string[],
  inputType: "query" | "document",
): Promise<number[][]> {
  if (!texts.length) return [];
  const model = jinaEmbedModelId();
  const vectors: number[][] = [];

  for (const chunk of chunkTexts(texts)) {
    try {
      const result = await jinaPost<{
        data?: Array<{ index?: number; embedding?: number[] }>;
        usage?: JinaUsage;
      }>("/embeddings", {
        model,
        task: inputType === "query" ? "retrieval.query" : "retrieval.passage",
        dimensions: JINA_EMBED_DIMS,
        input: chunk,
      });
      const ordered = [...(result.data ?? [])].sort(
        (a, b) => (a.index ?? 0) - (b.index ?? 0),
      );
      const batch = ordered.map((item) => item.embedding ?? []);
      if (
        batch.length !== chunk.length ||
        batch.some((embedding) => embedding.length !== JINA_EMBED_DIMS)
      ) {
        throw new Error(
          `Jina embeddings returned ${batch.length} vectors for ${chunk.length} inputs`,
        );
      }
      const promptTokens =
        result.usage?.total_tokens ??
        result.usage?.prompt_tokens ??
        chunk.reduce((sum, text) => sum + estimateTokens(text), 0);
      await recordGeminiUsage({
        model,
        purpose: "embedding",
        promptTokens,
        outputTokens: 0,
        totalTokens: promptTokens,
        estimated:
          result.usage?.total_tokens == null &&
          result.usage?.prompt_tokens == null,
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

export async function jinaEmbed(
  text: string,
  inputType: "query" | "document",
): Promise<number[]> {
  const [embedding] = await jinaEmbedMany([text], inputType);
  if (!embedding) throw new Error("Jina embeddings returned no vector");
  return embedding;
}

export async function jinaRerank(
  query: string,
  documents: string[],
): Promise<number[]> {
  if (!documents.length) return [];
  const model = jinaRerankModelId();
  try {
    const result = await jinaPost<{
      results?: Array<{ index?: number; relevance_score?: number }>;
      data?: Array<{ index?: number; relevance_score?: number }>;
      usage?: JinaUsage;
    }>("/rerank", {
      model,
      query,
      documents,
    });
    const ranked = [...(result.results ?? result.data ?? [])].sort(
      (a, b) => (b.relevance_score ?? 0) - (a.relevance_score ?? 0),
    );
    const promptTokens =
      result.usage?.total_tokens ??
      result.usage?.prompt_tokens ??
      Math.max(1, Math.ceil((query.length + documents.join("").length) / 4));
    await recordGeminiUsage({
      model,
      purpose: "rerank",
      promptTokens,
      outputTokens: 0,
      totalTokens: promptTokens,
      estimated:
        result.usage?.total_tokens == null && result.usage?.prompt_tokens == null,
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
