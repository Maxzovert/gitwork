import { PLAN_ENTITLEMENTS, type FeatureAccess } from "@/lib/plans";
import type { PlanTier } from "@prisma/client";

function accessLabel(access: FeatureAccess) {
  if (access === true) return "Yes";
  if (access === "limited") return "Limited";
  return "—";
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function priceForPlan(plan: PlanTier) {
  if (plan === "FREE") {
    return { priceLabel: "₹0", cadence: "forever" };
  }
  // Marketing labels from product strategy (INR). Checkout may still use Stripe USD until localized.
  if (plan === "BASIC") {
    return { priceLabel: "₹599", cadence: "/ 30 days" };
  }
  return { priceLabel: "₹1,299", cadence: "/ 30 days" };
}

export type PlanColumn = {
  id: PlanTier;
  label: string;
  priceLabel: string;
  cadence: string;
  highlight: boolean;
  tagline: string;
  ctaLabel: string;
  ctaHref: string;
};

export const PLAN_COLUMNS: PlanColumn[] = (
  ["FREE", "BASIC", "PRO"] as const
).map((id) => {
  const ent = PLAN_ENTITLEMENTS[id];
  const price = priceForPlan(id);
  return {
    id,
    label: ent.label,
    priceLabel: price.priceLabel,
    cadence: price.cadence,
    highlight: id === "PRO",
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

/** Relative AI/indexing throughput marketed in plan comparison. */
export const PLAN_PROCESSING_SPEED: Record<PlanTier, string> = {
  FREE: "Standard",
  BASIC: "Faster",
  PRO: "Fastest",
};

/** Short bullets for card / dialog layouts (not the full matrix). */
export const PLAN_CARD_HIGHLIGHTS: Record<PlanTier, string[]> = {
  FREE: [
    "10,000 lifetime AI credits",
    "Standard processing speed",
    "100 files / project · 1 seat",
    "Basic Q&A · basic overview",
    "Unlimited projects",
  ],
  BASIC: [
    "50,000 credits / 30 days",
    "Faster indexing, summaries & answers",
    "500 files · full Q&A + snippets",
    "Limited meetings & PR digests",
    "Unlimited projects · 3 seats",
  ],
  PRO: [
    "150,000 credits / 30 days",
    "Fastest processing priority",
    "2,000 files · deep Q&A",
    "Meetings, digests, architecture",
    "Cross-project · 5+ seats",
  ],
};

export type PlanTableRow = {
  feature: string;
  values: Record<PlanTier, string>;
};

/** Feature comparison rows matching the product strategy table. */
export const PLAN_TABLE_ROWS: PlanTableRow[] = [
  {
    feature: "AI credits",
    values: {
      FREE: `${PLAN_ENTITLEMENTS.FREE.credits.amount.toLocaleString()} lifetime`,
      BASIC: `${PLAN_ENTITLEMENTS.BASIC.credits.amount.toLocaleString()} / 30 days`,
      PRO: `${PLAN_ENTITLEMENTS.PRO.credits.amount.toLocaleString()} / 30 days`,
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
      FREE: PLAN_ENTITLEMENTS.FREE.maxFilesPerProject.toLocaleString(),
      BASIC: PLAN_ENTITLEMENTS.BASIC.maxFilesPerProject.toLocaleString(),
      PRO: PLAN_ENTITLEMENTS.PRO.maxFilesPerProject.toLocaleString(),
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
