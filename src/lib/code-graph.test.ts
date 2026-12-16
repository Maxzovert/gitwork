import { describe, expect, it } from "vitest";

import { extractCodeGraph } from "./code-graph";

describe("extractCodeGraph", () => {
  it("reads TypeScript imports and exported names", () => {
    const graph = extractCodeGraph(
      "src/lib/credits.ts",
      `import { db } from "./db";
import type { Plan } from "../plans";
export function spendCredits() {}
export class Billing {}
`,
    );
    expect(graph.imports).toEqual(["src/lib/db", "src/plans"]);
    expect(graph.symbols).toEqual(["spendCredits", "Billing"]);
  });

  it("reads Python relative imports and top-level names", () => {
    const graph = extractCodeGraph(
      "src/billing_api.py",
      `from .billing import charge
import os

def charge_user():
    pass

class Invoice:
    pass
`,
    );
    expect(graph.imports).toEqual(["src/billing"]);
    expect(graph.symbols).toEqual(["charge_user", "Invoice"]);
  });
});
