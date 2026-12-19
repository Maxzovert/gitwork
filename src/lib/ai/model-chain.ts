export type ChatProvider = "google" | "anthropic";

export type ChatModel = {
  provider: ChatProvider;
  id: string;
};

export const GEMINI_FLASH_MODEL = "gemini-3.1-flash-lite";

export const GEMINI_FLASH: ChatModel = {
  provider: "google",
  id: GEMINI_FLASH_MODEL,
};

export function claudeModelId() {
  return process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-5";
}

export function jinaEmbedModelId() {
  return process.env.JINA_EMBED_MODEL?.trim() || "jina-embeddings-v3";
}

export function jinaRerankModelId() {
  return process.env.JINA_RERANK_MODEL?.trim() || "jina-reranker-v2-base-multilingual";
}

export function claudeSonnet(): ChatModel {
  return { provider: "anthropic", id: claudeModelId() };
}

/** Summaries and other text stay on Gemini Flash. */
export function defaultChatChain(): ChatModel[] {
  return [GEMINI_FLASH];
}

/**
 * Pro and Plus code review prefer Claude, then Gemini.
 * Free review is Gemini only.
 */
export function reviewModelChain(depth: "basic" | "limited" | "full"): ChatModel[] {
  if (depth === "basic") return [GEMINI_FLASH];
  return [claudeSonnet(), GEMINI_FLASH];
}

export type ModelErrorKind = "retry" | "failover";

/** Rate limits stay on the same model. Quota, outages, auth, and retired models move on. */
export function classifyModelError(error: unknown): ModelErrorKind {
  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  const isDailyQuota =
    message.includes("PerDay") || message.includes("GenerateRequestsPerDay");
  const isModelGone =
    message.includes("404") || lower.includes("no longer available");
  const isAuth =
    message.includes("401") ||
    message.includes("403") ||
    lower.includes("api key") ||
    lower.includes("unauthorized") ||
    lower.includes("authentication");
  const isServer =
    /\b5\d\d\b/.test(message) ||
    lower.includes("timeout") ||
    lower.includes("timed out") ||
    lower.includes("etimedout") ||
    lower.includes("econnreset") ||
    lower.includes("network");
  const isRateLimit =
    !isDailyQuota &&
    (message.includes("429") || lower.includes("quota") || lower.includes("rate"));

  if (isModelGone || isDailyQuota || isAuth || isServer) return "failover";
  if (isRateLimit) return "retry";
  return "failover";
}

const CHAIN_ATTEMPTS = 3;

export async function generateWithChain(params: {
  chain: ChatModel[];
  call: (model: ChatModel) => Promise<string>;
  sleep?: (ms: number) => Promise<void>;
}): Promise<{ model: string; text: string }> {
  const sleep = params.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  let lastError: unknown;

  for (const model of params.chain) {
    for (let attempt = 0; attempt < CHAIN_ATTEMPTS; attempt++) {
      try {
        const text = await params.call(model);
        return { model: model.id, text };
      } catch (error) {
        lastError = error;
        const kind = classifyModelError(error);
        if (kind === "retry" && attempt < CHAIN_ATTEMPTS - 1) {
          const message = error instanceof Error ? error.message : String(error);
          const retryMatch = message.match(/retry in ([\d.]+)s/i);
          const waitMs = retryMatch?.[1]
            ? Math.ceil(parseFloat(retryMatch[1]) * 1000) + 500
            : Math.min(30_000, 2000 * 2 ** attempt);
          await sleep(waitMs);
          continue;
        }
        break;
      }
    }
  }

  const detail = lastError instanceof Error ? lastError.message : String(lastError ?? "no models");
  throw new Error(`model chain exhausted: ${detail}`);
}
