import { db } from "@/server/db";

/**
 * Paid-tier list prices, USD per token.
 * Source: https://ai.google.dev/gemini-api/docs/pricing (checked 2026-12-11).
 * Text input for Flash-Lite. Output includes thinking tokens.
 * Free tier is billed $0; this estimates what the same usage costs after billing is on.
 */
const USD_PER_TOKEN: Record<string, { input: number; output: number }> = {
  "gemini-3.1-flash-lite": { input: 0.25 / 1_000_000, output: 1.5 / 1_000_000 },
  "gemini-3.1-flash-lite-preview": {
    input: 0.25 / 1_000_000,
    output: 1.5 / 1_000_000,
  },
  "gemini-embedding-001": { input: 0.15 / 1_000_000, output: 0 },
  // Anthropic Sonnet list price: $3 / $15 per 1M tokens.
  "claude-sonnet-4-5": { input: 3 / 1_000_000, output: 15 / 1_000_000 },
  // Jina paid-key list price. Free keys include a token grant, billed here at the paid rate.
  "jina-embeddings-v3": { input: 0.05 / 1_000_000, output: 0 },
  "jina-reranker-v2-base-multilingual": { input: 0.05 / 1_000_000, output: 0 },
  // Historical Voyage calls still show up in the usage log.
  "voyage-4-lite": { input: 0.02 / 1_000_000, output: 0 },
  "rerank-2.5-lite": { input: 0.02 / 1_000_000, output: 0 },
};

const FALLBACK_PRICE = USD_PER_TOKEN["gemini-3.1-flash-lite"]!;

export type GeminiUsageInput = {
  model: string;
  purpose: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens?: number;
  estimated?: boolean;
  ok?: boolean;
};

export function estimateCostMicroUsd(
  model: string,
  promptTokens: number,
  outputTokens: number,
) {
  const key = model.replace(/^models\//, "");
  const price = USD_PER_TOKEN[key] ?? FALLBACK_PRICE;
  return Math.round(
    promptTokens * price.input * 1_000_000 +
      outputTokens * price.output * 1_000_000,
  );
}

export function modelHasListPrice(model: string) {
  return Boolean(USD_PER_TOKEN[model.replace(/^models\//, "")]);
}

/** Persist one API attempt. Never throws — a logging failure must not break the product call. */
export async function recordGeminiUsage(input: GeminiUsageInput) {
  const promptTokens = Math.max(0, Math.round(input.promptTokens || 0));
  const outputTokens = Math.max(0, Math.round(input.outputTokens || 0));
  const totalTokens = Math.max(
    0,
    Math.round(input.totalTokens ?? promptTokens + outputTokens),
  );
  const ok = input.ok ?? true;
  const priced = modelHasListPrice(input.model);

  try {
    await db.geminiApiUsage.create({
      data: {
        model: input.model.replace(/^models\//, ""),
        purpose: input.purpose,
        promptTokens,
        outputTokens,
        totalTokens,
        costMicroUsd: ok
          ? estimateCostMicroUsd(input.model, promptTokens, outputTokens)
          : 0,
        estimated: input.estimated || !priced,
        ok,
      },
    });
  } catch (error) {
    console.error("Failed to record Gemini usage:", error);
  }
}
