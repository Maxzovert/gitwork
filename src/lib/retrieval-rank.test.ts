import { describe, expect, it } from "vitest";

import { composeRetrieval, type RetrievalFile } from "./retrieval-rank";

function file(partial: Partial<RetrievalFile> & { filename: string }): RetrievalFile {
  return {
    filename: partial.filename,
    sourcecode: partial.sourcecode ?? "",
    summary: partial.summary ?? "",
    imports: partial.imports ?? [],
    symbols: partial.symbols ?? [],
  };
}

const catalog: RetrievalFile[] = [
  file({
    filename: "src/a.ts",
    imports: ["src/b"],
    symbols: ["foo"],
    sourcecode: "export function foo() {}",
  }),
  file({ filename: "src/b.ts", imports: ["src/c"] }),
  file({ filename: "src/c.ts" }),
  file({ filename: "src/d.ts", sourcecode: "foo()" }),
  file({ filename: "src/e.ts", sourcecode: "unrelated" }),
  file({ filename: "src/mod.ts", summary: "module sibling" }),
];

const byName = Object.fromEntries(catalog.map((item) => [item.filename, item]));

describe("composeRetrieval", () => {
  it("keeps Free on vector-first keyword hits without rerank or expansion", async () => {
    let rerankCalls = 0;
    const result = await composeRetrieval({
      level: "standard",
      vectorHits: [byName["src/a.ts"]!],
      keywordHits: [byName["src/e.ts"]!, byName["src/d.ts"]!, byName["src/c.ts"]!],
      catalog,
      seedLimit: 4,
      rerank: async () => {
        rerankCalls += 1;
        return null;
      },
    });
    expect(rerankCalls).toBe(0);
    expect(result.files.map((item) => item.filename)).toEqual([
      "src/a.ts",
      "src/e.ts",
      "src/d.ts",
    ]);
  });

  it("fuses and expands one hop for Pro", async () => {
    let rerankCalls = 0;
    const result = await composeRetrieval({
      level: "advanced",
      vectorHits: [byName["src/a.ts"]!],
      keywordHits: [],
      catalog,
      seedLimit: 6,
      rerank: async (hits) => {
        rerankCalls += 1;
        return hits;
      },
    });
    expect(rerankCalls).toBe(1);
    expect(result.files.map((item) => item.filename)).toEqual([
      "src/a.ts",
      "src/b.ts",
    ]);
  });

  it("follows two hops, callers, and architecture files for Plus", async () => {
    const result = await composeRetrieval({
      level: "deep",
      vectorHits: [byName["src/a.ts"]!],
      keywordHits: [],
      catalog,
      seedLimit: 12,
      architectureFiles: ["src/mod.ts"],
      rerank: async (hits) => hits,
    });
    expect(result.files.map((item) => item.filename)).toEqual([
      "src/a.ts",
      "src/b.ts",
      "src/c.ts",
      "src/d.ts",
      "src/mod.ts",
    ]);
  });

  it("keeps fused order when rerank fails", async () => {
    const result = await composeRetrieval({
      level: "advanced",
      vectorHits: [byName["src/a.ts"]!, byName["src/b.ts"]!],
      keywordHits: [byName["src/b.ts"]!, byName["src/e.ts"]!],
      catalog: [byName["src/a.ts"]!, byName["src/b.ts"]!, byName["src/e.ts"]!],
      seedLimit: 3,
      rerank: async () => null,
    });
    expect(result.files.map((item) => item.filename)).toEqual([
      "src/b.ts",
      "src/a.ts",
      "src/e.ts",
    ]);
  });
});
