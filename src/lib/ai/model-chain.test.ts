import { describe, expect, it } from "vitest";

import {
  GEMINI_FLASH,
  classifyModelError,
  generateWithChain,
  reviewModelChain,
  type ChatModel,
} from "./model-chain";

const claude: ChatModel = { provider: "anthropic", id: "claude-sonnet-4-5" };

describe("reviewModelChain", () => {
  it("uses Gemini only for a basic review", () => {
    expect(reviewModelChain("basic")).toEqual([GEMINI_FLASH]);
  });

  it("tries Claude before Gemini for paid reviews", () => {
    expect(reviewModelChain("limited").map((model) => model.provider)).toEqual([
      "anthropic",
      "google",
    ]);
    expect(reviewModelChain("full")[1]).toEqual(GEMINI_FLASH);
  });
});

describe("generateWithChain", () => {
  it("returns the Gemini result when Claude is down", async () => {
    const calls: string[] = [];
    const result = await generateWithChain({
      chain: [claude, GEMINI_FLASH],
      sleep: async () => undefined,
      call: async (model) => {
        calls.push(model.id);
        if (model.provider === "anthropic") {
          throw new Error("503 Service Unavailable");
        }
        return "gemini ok";
      },
    });
    expect(result).toEqual({ model: GEMINI_FLASH.id, text: "gemini ok" });
    expect(calls).toEqual([claude.id, GEMINI_FLASH.id]);
  });

  it("retries a rate limit on the same model before moving on", async () => {
    const calls: string[] = [];
    const result = await generateWithChain({
      chain: [claude, GEMINI_FLASH],
      sleep: async () => undefined,
      call: async (model) => {
        calls.push(model.id);
        if (model.provider === "anthropic") {
          throw new Error("429 rate limit");
        }
        return "gemini ok";
      },
    });
    expect(result.text).toBe("gemini ok");
    expect(calls.filter((id) => id === claude.id)).toHaveLength(3);
    expect(calls.at(-1)).toBe(GEMINI_FLASH.id);
  });
});

describe("classifyModelError", () => {
  it("retries rate limits and fails over on outages", () => {
    expect(classifyModelError(new Error("429 rate"))).toBe("retry");
    expect(classifyModelError(new Error("503 unavailable"))).toBe("failover");
    expect(classifyModelError(new Error("401 ANTHROPIC_API_KEY is not set"))).toBe(
      "failover",
    );
    expect(classifyModelError(new Error("model is no longer available"))).toBe(
      "failover",
    );
  });
});
