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

  it("uses Gemini for a new Free project and Voyage for a new paid project", () => {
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
    ).toBe("VOYAGE");
    expect(
      chooseEmbeddingProvider({
        current: null,
        ownerPlan: "PRO",
        alreadyIndexed: false,
      }),
    ).toBe("VOYAGE");
  });

  it("does not switch a Voyage repo back to Gemini after a downgrade", () => {
    expect(
      chooseEmbeddingProvider({
        current: "VOYAGE",
        ownerPlan: "FREE",
        alreadyIndexed: true,
      }),
    ).toBe("VOYAGE");
  });
});

describe("embedWithProvider", () => {
  it("does not call Gemini when Voyage fails", async () => {
    let geminiCalls = 0;
    await expect(
      embedWithProvider({
        provider: "VOYAGE",
        text: "file",
        embedders: {
          voyage: async () => {
            throw new Error("Voyage down");
          },
          gemini: async () => {
            geminiCalls += 1;
            return [1];
          },
        },
      }),
    ).rejects.toThrow(/Voyage down/);
    expect(geminiCalls).toBe(0);
  });
});
