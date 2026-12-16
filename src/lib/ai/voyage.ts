import { recordGeminiUsage } from "@/lib/gemini-usage";
import { voyageEmbedModelId, voyageRerankModelId } from "@/lib/ai/model-chain";
import { VOYAGE_EMBED_DIMS } from "@/lib/embedding-provider";

const VOYAGE_URL = "https://api.voyageai.com/v1";

type VoyageUsage = { total_tokens?: number };

async function voyagePost<T>(path: string, body: unknown): Promise<T> {
  const apiKey = process.env.VOYAGE_API_KEY;
  if (!apiKey) {
    throw new Error("401 VOYAGE_API_KEY is not set");
  }
  const response = await fetch(`${VOYAGE_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Voyage ${response.status}: ${detail.slice(0, 300)}`);
  }
  return (await response.json()) as T;
}

export async function voyageEmbed(
  text: string,
  inputType: "query" | "document",
): Promise<number[]> {
  const model = voyageEmbedModelId();
  try {
    const result = await voyagePost<{
      data?: Array<{ embedding?: number[] }>;
      usage?: VoyageUsage;
    }>("/embeddings", {
      input: [text],
      model,
      input_type: inputType,
      output_dimension: VOYAGE_EMBED_DIMS,
    });
    const embedding = result.data?.[0]?.embedding;
    if (!embedding?.length) {
      throw new Error("Voyage embeddings returned no vector");
    }
    if (embedding.length !== VOYAGE_EMBED_DIMS) {
      throw new Error(
        `Voyage embeddings returned ${embedding.length} dims, expected ${VOYAGE_EMBED_DIMS}`,
      );
    }
    const promptTokens =
      result.usage?.total_tokens ?? Math.max(1, Math.ceil(text.length / 4));
    await recordGeminiUsage({
      model,
      purpose: "embedding",
      promptTokens,
      outputTokens: 0,
      totalTokens: promptTokens,
      estimated: result.usage?.total_tokens == null,
      ok: true,
    });
    return embedding;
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
