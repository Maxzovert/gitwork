import { describe, expect, it } from "vitest";

import {
  buildPatchExcerpt,
  buildPullRequestDeepInput,
  cacheSatisfies,
  findMissingTests,
  groupFilesByModule,
  normalizePullRequestDeepResult,
  PR_PATCH_BUDGET,
  type PullRequestDeepInput,
} from "./pr-analysis";

describe("findMissingTests", () => {
  it("flags source files with no matching test changed", () => {
    const missing = findMissingTests([
      "src/lib/billing.ts",
      "src/lib/billing.test.ts",
      "src/lib/credits.ts",
    ]);
    expect(missing).toEqual(["src/lib/credits.ts"]);
  });

  it("matches tests under __tests__ and ignores non-source files", () => {
    const missing = findMissingTests([
      "src/lib/parser.ts",
      "src/lib/__tests__/parser.spec.ts",
      "README.md",
      "package.json",
    ]);
    expect(missing).toEqual([]);
  });
});

describe("groupFilesByModule", () => {
  const modules = [
    { name: "Auth", keyFiles: ["src/server/auth/session.ts"] },
    { name: "Billing", keyFiles: ["src/lib/credits.ts"] },
  ];

  it("places files under the module whose key file shares their directory", () => {
    const groups = groupFilesByModule(
      ["src/server/auth/middleware.ts", "src/lib/credits.ts", "src/lib/plans.ts"],
      modules,
    );
    const byName = Object.fromEntries(groups.map((g) => [g.name, g.files]));
    expect(byName.Auth).toEqual(["src/server/auth/middleware.ts"]);
    expect(byName.Billing).toEqual(["src/lib/credits.ts", "src/lib/plans.ts"]);
  });

  it("falls back to top-level folder for unmapped files", () => {
    const groups = groupFilesByModule(["docs/guide.md"], modules);
    expect(groups).toEqual([{ name: "docs (folder)", files: ["docs/guide.md"] }]);
  });
});

describe("cacheSatisfies", () => {
  it("lets a deeper cache satisfy a shallower review", () => {
    expect(cacheSatisfies("full", "limited")).toBe(true);
    expect(cacheSatisfies("full", "basic")).toBe(true);
    expect(cacheSatisfies("limited", "basic")).toBe(true);
  });

  it("does not let a Pro cache satisfy a Plus review", () => {
    expect(cacheSatisfies("limited", "full")).toBe(false);
    expect(cacheSatisfies("basic", "limited")).toBe(false);
  });
});

describe("buildPatchExcerpt", () => {
  it("stays within the budget and lists files that were omitted", () => {
    const big = "+line\n".repeat(1_000);
    const excerpt = buildPatchExcerpt(
      [
        { filename: "a.ts", patch: big },
        { filename: "b.ts", patch: big },
        { filename: "c.ts", patch: big },
      ],
      3_000,
    );
    expect(excerpt.text.length).toBeLessThanOrEqual(3_000 + 200);
    expect(excerpt.omitted).toEqual(["c.ts"]);
  });

  it("notes files without a textual patch", () => {
    const excerpt = buildPatchExcerpt(
      [{ filename: "logo.png", patch: null }],
      PR_PATCH_BUDGET.limited,
    );
    expect(excerpt.text).toContain("logo.png (no textual patch");
  });
});

describe("buildPullRequestDeepInput", () => {
  const files = [
    { filename: "src/lib/credits.ts", patch: "+charge()" },
    { filename: "src/lib/credits.test.ts", patch: "+it()" },
    { filename: "src/server/routes/billing.ts", patch: "+route()" },
  ];
  const modules = [{ name: "Billing", keyFiles: ["src/lib/credits.ts"] }];

  it("limits Pro depth to affected systems: no test gaps, history or commits", () => {
    const input = buildPullRequestDeepInput({
      depth: "limited",
      title: "Charge on analyse",
      body: null,
      files,
      modules,
      fileSummaries: [{ filename: "src/lib/credits.ts", summary: "spends credits" }],
      recentCommits: ["fix billing"],
    });
    expect(input.missingTestFiles).toEqual([]);
    expect(input.recentCommits).toEqual([]);
    expect(input.affectedModules.map((m) => m.name)).toContain("Billing");
  });

  it("includes test gaps and commits at Plus depth", () => {
    const input = buildPullRequestDeepInput({
      depth: "full",
      title: "Charge on analyse",
      body: "details",
      files,
      modules,
      fileSummaries: [],
      recentCommits: ["fix billing"],
    });
    expect(input.missingTestFiles).toEqual(["src/server/routes/billing.ts"]);
    expect(input.recentCommits).toEqual(["fix billing"]);
  });

  it("allows only paths that are changed, mapped, or indexed", () => {
    const input = buildPullRequestDeepInput({
      depth: "full",
      title: "t",
      body: null,
      files,
      modules,
      fileSummaries: [],
      recentCommits: [],
    });
    expect(new Set(input.allowedFiles)).toEqual(
      new Set([
        "src/lib/credits.ts",
        "src/lib/credits.test.ts",
        "src/server/routes/billing.ts",
      ]),
    );
  });
});

describe("normalizePullRequestDeepResult", () => {
  const baseInput: PullRequestDeepInput = {
    depth: "limited",
    title: "t",
    body: "",
    filenames: ["src/a.ts"],
    patchExcerpt: "",
    omittedPatchFiles: [],
    affectedModules: [],
    missingTestFiles: [],
    fileSummaries: [],
    recentCommits: [],
    relatedFiles: [],
    allowedFiles: ["src/a.ts"],
  };

  it("drops invented file paths and invalid severities", () => {
    const result = normalizePullRequestDeepResult(
      {
        summary: "Changes a.",
        affectedSystems: [
          { name: "A", files: ["src/a.ts", "src/invented.ts"], why: "x" },
        ],
        regressionRisks: [{ area: "x", severity: "critical" as never, why: "y" }],
      },
      baseInput,
    );
    expect(result.affectedSystems[0]?.files).toEqual(["src/a.ts"]);
    expect(result.regressionRisks[0]?.severity).toBe("low");
  });

  it("strips Plus-only sections from Pro results", () => {
    const result = normalizePullRequestDeepResult(
      {
        summary: "s",
        missingTests: ["src/a.ts"],
        relatedHistory: ["old commit"],
      },
      baseInput,
    );
    expect(result.missingTests).toEqual([]);
    expect(result.relatedHistory).toEqual([]);
  });
});
