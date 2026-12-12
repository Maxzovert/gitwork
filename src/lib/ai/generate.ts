import { createAnthropic } from "@ai-sdk/anthropic";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { generateText } from "ai";

import { recordGeminiUsage } from "@/lib/gemini-usage";
import {
  defaultChatChain,
  generateWithChain,
  type ChatModel,
} from "@/lib/ai/model-chain";

const gemini = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || "");

type UsageLike = {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
};

function promptText(request: unknown) {
  if (typeof request === "string") return request;
  if (Array.isArray(request)) {
    return request
      .map((part) => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");
  }
  return String(request ?? "");
}

async function callGemini(modelId: string, prompt: string, purpose: string) {
  const model = gemini.getGenerativeModel({ model: modelId });
  const response = await model.generateContent(prompt);
  const text = response.response.text();
  const usage = response.response.usageMetadata as UsageLike | undefined;
  const promptTokens = usage?.promptTokenCount ?? 0;
  const totalTokens =
    usage?.totalTokenCount ?? promptTokens + (usage?.candidatesTokenCount ?? 0);
  await recordGeminiUsage({
    model: modelId,
    purpose,
    promptTokens,
    outputTokens: Math.max(0, totalTokens - promptTokens),
    totalTokens,
    estimated: !usage,
    ok: true,
  });
  return text;
}

async function callClaude(modelId: string, prompt: string, purpose: string) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("401 ANTHROPIC_API_KEY is not set");
  }
  const anthropic = createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const result = await generateText({
    model: anthropic(modelId),
    prompt,
  });
  const usage = result.usage as UsageLike;
  const promptTokens = usage.inputTokens ?? usage.promptTokenCount ?? 0;
  const outputTokens = usage.outputTokens ?? usage.candidatesTokenCount ?? 0;
  await recordGeminiUsage({
    model: modelId,
    purpose,
    promptTokens,
    outputTokens,
    totalTokens: usage.totalTokens ?? usage.totalTokenCount ?? promptTokens + outputTokens,
    estimated: usage.inputTokens == null && usage.promptTokenCount == null,
    ok: true,
  });
  return result.text;
}

async function callModel(model: ChatModel, prompt: string, purpose: string) {
  try {
    if (model.provider === "anthropic") {
      return await callClaude(model.id, prompt, purpose);
    }
    return await callGemini(model.id, prompt, purpose);
  } catch (error) {
    await recordGeminiUsage({
      model: model.id,
      purpose,
      promptTokens: 0,
      outputTokens: 0,
      estimated: true,
      ok: false,
    });
    throw error;
  }
}

export async function generateChat(params: {
  purpose: string;
  prompt: string;
  chain?: ChatModel[];
}) {
  const chain = params.chain?.length ? params.chain : defaultChatChain();
  const result = await generateWithChain({
    chain,
    call: (model) => callModel(model, params.prompt, params.purpose),
  });
  if (chain.length > 1) {
    console.info(`ai ${params.purpose} answered with ${result.model}`);
  }
  return result;
}

/** Shape expected by the existing Gemini helpers. */
export function trackedChat(purpose: string) {
  return {
    generateContent: async (request: unknown) => {
      const { text } = await generateChat({
        purpose,
        prompt: promptText(request),
      });
      return { response: { text: () => text } };
    },
  };
}
