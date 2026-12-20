import type { EmbeddingProvider, PlanTier } from "@prisma/client";

export type EmbeddingProviderId = EmbeddingProvider;

export const GEMINI_EMBED_DIMS = 768;
export const JINA_EMBED_DIMS = 1024;

export function embeddingDims(provider: EmbeddingProviderId) {
  return provider === "GEMINI" ? GEMINI_EMBED_DIMS : JINA_EMBED_DIMS;
}

export function embeddingColumn(provider: EmbeddingProviderId) {
  return provider === "GEMINI" ? "summaryEmbeddings" : "jinaEmbeddings";
}

/**
 * Provider is chosen once. An existing choice, or any repo that already has
 * an index, stays on that provider even if the owner later changes plan.
 * Voyage indexes are moved to Jina and must be rebuilt.
 */
export function chooseEmbeddingProvider(params: {
  current: EmbeddingProviderId | null | undefined;
  ownerPlan: PlanTier;
  alreadyIndexed: boolean;
}): EmbeddingProviderId {
  if (params.current === "VOYAGE") return "JINA";
  if (params.current === "GEMINI" || params.current === "JINA") {
    return params.current;
  }
  if (params.alreadyIndexed) return "GEMINI";
  if (params.ownerPlan === "FREE") return "GEMINI";
  return "JINA";
}

/**
 * Calls only the embedder for the chosen provider.
 * A Jina failure must not write a Gemini vector into the same project.
 */
export async function embedWithProvider(params: {
  provider: EmbeddingProviderId;
  text: string;
  embedders: {
    gemini: (text: string) => Promise<number[]>;
    jina: (text: string) => Promise<number[]>;
  };
}): Promise<number[]> {
  if (params.provider === "JINA" || params.provider === "VOYAGE") {
    return params.embedders.jina(params.text);
  }
  return params.embedders.gemini(params.text);
}
