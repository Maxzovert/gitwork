import type { EmbeddingProvider, PlanTier } from "@prisma/client";

export type EmbeddingProviderId = EmbeddingProvider;

export const GEMINI_EMBED_DIMS = 768;
export const VOYAGE_EMBED_DIMS = 1024;

export function embeddingDims(provider: EmbeddingProviderId) {
  return provider === "VOYAGE" ? VOYAGE_EMBED_DIMS : GEMINI_EMBED_DIMS;
}

export function embeddingColumn(provider: EmbeddingProviderId) {
  return provider === "VOYAGE" ? "voyageEmbeddings" : "summaryEmbeddings";
}

/**
 * Provider is chosen once. An existing choice, or any repo that already has
 * an index, stays on that provider even if the owner later changes plan.
 */
export function chooseEmbeddingProvider(params: {
  current: EmbeddingProviderId | null | undefined;
  ownerPlan: PlanTier;
  alreadyIndexed: boolean;
}): EmbeddingProviderId {
  if (params.current === "GEMINI" || params.current === "VOYAGE") {
    return params.current;
  }
  if (params.alreadyIndexed) return "GEMINI";
  if (params.ownerPlan === "FREE") return "GEMINI";
  return "VOYAGE";
}

/**
 * Calls only the embedder for the chosen provider.
 * A Voyage failure must not write a Gemini vector into the same project.
 */
export async function embedWithProvider(params: {
  provider: EmbeddingProviderId;
  text: string;
  embedders: {
    gemini: (text: string) => Promise<number[]>;
    voyage: (text: string) => Promise<number[]>;
  };
}): Promise<number[]> {
  if (params.provider === "VOYAGE") {
    return params.embedders.voyage(params.text);
  }
  return params.embedders.gemini(params.text);
}
