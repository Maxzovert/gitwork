import {
  type BillingCurrency,
  type PlanBillingInterval,
  priceLabelForPlan,
} from "@/lib/billing-currency";
import { PLAN_ENTITLEMENTS, retrievalLabel, type FeatureAccess } from "@/lib/plans";
import type { PlanTier } from "@prisma/client";

function accessLabel(access: FeatureAccess) {
  if (access === true) return "Yes";
  if (access === "limited") return "Limited";
  return "—";
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export type PlanColumn = {
  id: PlanTier;
  label: string;
  priceLabel: string;
  cadence: string;
  highlight: boolean;
  popular: boolean;
  tagline: string;
  ctaLabel: string;
  ctaHref: string;
};

export function getPlanColumns(
  currency: BillingCurrency = "usd",
  interval: PlanBillingInterval = "month",
): PlanColumn[] {
  return (["FREE", "BASIC", "PRO"] as const).map((id) => {
    const ent = PLAN_ENTITLEMENTS[id];
    const price = priceLabelForPlan(id, currency, interval);
    return {
      id,
      label: ent.label,
      priceLabel: price.priceLabel,
      cadence: price.cadence,
      highlight: id === "BASIC",
      popular: id === "BASIC",
      tagline:
        id === "FREE"
          ? "Explore your codebase"
          : id === "BASIC"
            ? "Understand your codebase"
            : "Deeply work with your codebase",
      ctaLabel: id === "FREE" ? "Start free" : `Choose ${ent.label}`,
      ctaHref: id === "FREE" ? "/sign-up" : "/settings#credits",
    };
  });
}

/** Default columns (USD) for static public pages that don’t pass currency. */
export const PLAN_COLUMNS: PlanColumn[] = getPlanColumns("usd");

/** Relative AI/indexing throughput marketed in plan comparison. */
export const PLAN_PROCESSING_SPEED: Record<PlanTier, string> = {
  FREE: "Standard",
  BASIC: "Faster",
  PRO: "Fastest",
};

function paidCreditLine(plan: "BASIC" | "PRO", interval: PlanBillingInterval) {
  const amount = PLAN_ENTITLEMENTS[plan].credits.amount;
  if (interval === "year") {
    return `${formatCount(amount * 12)} credits / year`;
  }
  return `${formatCount(amount)} credits / 30 days`;
}

/** Short bullets for card / dialog layouts (not the full matrix). */
export function planCardHighlights(
  plan: PlanTier,
  interval: PlanBillingInterval = "month",
): string[] {
  if (plan === "FREE") {
    return [
      "10,000 lifetime AI credits",
      "Standard processing speed",
      "100 files / project · 1 seat",
      "Basic Q&A · basic overview",
      "Standard retrieval · Gemini review",
      "Unlimited projects",
    ];
  }
  if (plan === "BASIC") {
    return [
      paidCreditLine("BASIC", interval),
      "Faster indexing, summaries & answers",
      "500 files · full Q&A + snippets",
      "Limited meetings & PR digests",
      "Advanced retrieval · Claude review",
      "Unlimited projects · 3 seats",
    ];
  }
  return [
    paidCreditLine("PRO", interval),
    "Fastest processing priority",
    "2,000 files · deep Q&A",
    "Meetings, digests, architecture",
    "Cross-project · 5+ seats",
    "Deep retrieval · Claude review",
  ];
}

export type PlanTableRow = {
  feature: string;
  values: Record<PlanTier, string>;
};

/** Pin locale so SSR (often en-IN) and the browser don't hydrate-mismatch. */
function formatCount(n: number) {
  return n.toLocaleString("en-US");
}

export function getPlanTableRows(
  interval: PlanBillingInterval = "month",
): PlanTableRow[] {
  return PLAN_TABLE_ROWS.map((row) => {
    if (row.feature !== "AI credits" || interval === "month") return row;
    return {
      ...row,
      values: {
        FREE: row.values.FREE,
        BASIC: `${formatCount(PLAN_ENTITLEMENTS.BASIC.credits.amount * 12)} / year`,
        PRO: `${formatCount(PLAN_ENTITLEMENTS.PRO.credits.amount * 12)} / year`,
      },
    };
  });
}

/**
 * Rows shown on the landing comparison before "More".
 * Order follows PLAN_TABLE_ROWS. The full matrix stays on /pricing.
 */
export const PLAN_TABLE_PREVIEW_FEATURES = [
  "AI credits",
  "Processing speed",
  "Files / project",
  "Codebase Q&A",
  "Meetings",
  "Seats",
] as const;

/** Feature comparison rows matching the product strategy table. */
export const PLAN_TABLE_ROWS: PlanTableRow[] = [
  {
    feature: "AI credits",
    values: {
      FREE: `${formatCount(PLAN_ENTITLEMENTS.FREE.credits.amount)} lifetime`,
      BASIC: `${formatCount(PLAN_ENTITLEMENTS.BASIC.credits.amount)} / 30 days`,
      PRO: `${formatCount(PLAN_ENTITLEMENTS.PRO.credits.amount)} / 30 days`,
    },
  },
  {
    feature: "Processing speed",
    values: {
      FREE: PLAN_PROCESSING_SPEED.FREE,
      BASIC: PLAN_PROCESSING_SPEED.BASIC,
      PRO: PLAN_PROCESSING_SPEED.PRO,
    },
  },
  {
    feature: "Projects",
    values: { FREE: "Unlimited", BASIC: "Unlimited", PRO: "Unlimited" },
  },
  {
    feature: "Files / project",
    values: {
      FREE: formatCount(PLAN_ENTITLEMENTS.FREE.maxFilesPerProject),
      BASIC: formatCount(PLAN_ENTITLEMENTS.BASIC.maxFilesPerProject),
      PRO: formatCount(PLAN_ENTITLEMENTS.PRO.maxFilesPerProject),
    },
  },
  {
    feature: "Commits shown",
    values: {
      FREE: String(PLAN_ENTITLEMENTS.FREE.maxCommitsShown),
      BASIC: String(PLAN_ENTITLEMENTS.BASIC.maxCommitsShown),
      PRO: String(PLAN_ENTITLEMENTS.PRO.maxCommitsShown),
    },
  },
  {
    feature: "General AI chat",
    values: { FREE: "Yes", BASIC: "Yes", PRO: "Yes" },
  },
  {
    feature: "Retrieval",
    values: {
      FREE: retrievalLabel("FREE"),
      BASIC: retrievalLabel("BASIC"),
      PRO: retrievalLabel("PRO"),
    },
  },
  {
    feature: "Code review",
    values: {
      FREE: "Gemini Flash",
      BASIC: "Claude Sonnet",
      PRO: "Claude Sonnet",
    },
  },
  {
    feature: "Embeddings",
    values: {
      FREE: "Gemini",
      BASIC: "Jina embeddings on new repos",
      PRO: "Jina embeddings on new repos",
    },
  },
  {
    feature: "Codebase Q&A",
    values: {
      FREE: capitalize(PLAN_ENTITLEMENTS.FREE.qa),
      BASIC: capitalize(PLAN_ENTITLEMENTS.BASIC.qa),
      PRO: capitalize(PLAN_ENTITLEMENTS.PRO.qa),
    },
  },
  {
    feature: "File references",
    values: {
      FREE: PLAN_ENTITLEMENTS.FREE.fileReferences ? "Yes" : "—",
      BASIC: PLAN_ENTITLEMENTS.BASIC.fileReferences ? "Yes" : "—",
      PRO: PLAN_ENTITLEMENTS.PRO.fileReferences ? "Yes" : "—",
    },
  },
  {
    feature: "Code snippets",
    values: {
      FREE: PLAN_ENTITLEMENTS.FREE.codeSnippets ? "Yes" : "—",
      BASIC: PLAN_ENTITLEMENTS.BASIC.codeSnippets ? "Yes" : "—",
      PRO: PLAN_ENTITLEMENTS.PRO.codeSnippets ? "Yes" : "—",
    },
  },
  {
    feature: "Overview",
    values: {
      FREE: capitalize(PLAN_ENTITLEMENTS.FREE.overview),
      BASIC: capitalize(PLAN_ENTITLEMENTS.BASIC.overview),
      PRO: capitalize(PLAN_ENTITLEMENTS.PRO.overview),
    },
  },
  {
    feature: "PR digest",
    values: {
      FREE: accessLabel(PLAN_ENTITLEMENTS.FREE.prDigest),
      BASIC: accessLabel(PLAN_ENTITLEMENTS.BASIC.prDigest),
      PRO: accessLabel(PLAN_ENTITLEMENTS.PRO.prDigest),
    },
  },
  {
    feature: "Meetings",
    values: {
      FREE: accessLabel(PLAN_ENTITLEMENTS.FREE.meetings),
      BASIC: accessLabel(PLAN_ENTITLEMENTS.BASIC.meetings),
      PRO: accessLabel(PLAN_ENTITLEMENTS.PRO.meetings),
    },
  },
  {
    feature: "Architecture analysis",
    values: {
      FREE: accessLabel(PLAN_ENTITLEMENTS.FREE.architecture),
      BASIC: accessLabel(PLAN_ENTITLEMENTS.BASIC.architecture),
      PRO: accessLabel(PLAN_ENTITLEMENTS.PRO.architecture),
    },
  },
  {
    feature: "Cross-project analysis",
    values: {
      FREE: PLAN_ENTITLEMENTS.FREE.crossProject ? "Yes" : "—",
      BASIC: PLAN_ENTITLEMENTS.BASIC.crossProject ? "Yes" : "—",
      PRO: PLAN_ENTITLEMENTS.PRO.crossProject ? "Yes" : "—",
    },
  },
  {
    feature: "Seats",
    values: {
      FREE: String(PLAN_ENTITLEMENTS.FREE.seats),
      BASIC: String(PLAN_ENTITLEMENTS.BASIC.seats),
      PRO: `${PLAN_ENTITLEMENTS.PRO.seats}+`,
    },
  },
];
