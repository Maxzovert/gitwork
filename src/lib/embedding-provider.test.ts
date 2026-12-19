import { describe, expect, it } from "vitest";

import { chooseEmbeddingProvider, embedWithProvider } from "./embedding-provider";

describe("chooseEmbeddingProvider", () => {
  it("keeps Gemini for an existing project, even on reindex after an upgrade", () => {
    expect(
      chooseEmbeddingProvider({
        current: "GEMINI",
        ownerPlan: "PRO",
        alreadyIndexed: true,
      }),
    ).toBe("GEMINI");
    expect(
      chooseEmbeddingProvider({
        current: null,
        ownerPlan: "PRO",
        alreadyIndexed: true,
      }),
    ).toBe("GEMINI");
  });

  it("uses Gemini for a new Free project and Jina for a new paid project", () => {
    expect(
      chooseEmbeddingProvider({
        current: null,
        ownerPlan: "FREE",
        alreadyIndexed: false,
      }),
    ).toBe("GEMINI");
    expect(
      chooseEmbeddingProvider({
        current: null,
        ownerPlan: "BASIC",
        alreadyIndexed: false,
      }),
    ).toBe("JINA");
    expect(
      chooseEmbeddingProvider({
        current: null,
        ownerPlan: "PRO",
        alreadyIndexed: false,
      }),
    ).toBe("JINA");
  });

  it("moves a Voyage repo onto Jina", () => {
    expect(
      chooseEmbeddingProvider({
        current: "VOYAGE",
        ownerPlan: "FREE",
        alreadyIndexed: true,
      }),
    ).toBe("JINA");
  });
});

describe("embedWithProvider", () => {
  it("does not call Gemini when Jina fails", async () => {
    let geminiCalls = 0;
    await expect(
      embedWithProvider({
        provider: "JINA",
        text: "file",
        embedders: {
          jina: async () => {
            throw new Error("Jina down");
          },
          gemini: async () => {
            geminiCalls += 1;
            return [1];
          },
        },
      }),
    ).rejects.toThrow(/Jina down/);
    expect(geminiCalls).toBe(0);
  });
});
