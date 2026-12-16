import type { PlanTier } from "@prisma/client";

export type QaDepth = "basic" | "full" | "deep";
export type OverviewDepth = "basic" | "full" | "advanced";
export type FeatureAccess = false | "limited" | true;
export type RetrievalLevel = "standard" | "advanced" | "deep";
export type ReviewDepth = "basic" | "limited" | "full";

export type PlanEntitlements = {
  id: PlanTier;
  label: string;
  /** AI credit allotment */
  credits: {
    amount: number;
    /** lifetime = never auto-reset; period = refresh every `days` */
    mode: "lifetime" | "period";
    days?: number;
  };
  maxFilesPerProject: number;
  maxCommitsShown: number;
  seats: number;
  qa: QaDepth;
  fileReferences: boolean;
  codeSnippets: boolean;
  overview: OverviewDepth;
  prDigest: FeatureAccess;
  meetings: FeatureAccess;
  architecture: FeatureAccess;
  crossProject: boolean;
  generalChat: boolean;
  codebaseQa: boolean;
  /**
   * Pause between file summary/embed calls during indexing.
   * Lower = faster throughput (still subject to Gemini rate limits).
   */
  indexDelayMs: number;
};

/**
 * Plan entitlements vs AI credits are separate.
 * Projects are unlimited on every plan — gates are files, features, seats, and credits.
 * Credit amounts are a beta hypothesis; tune after measuring real API cost.
 */
export const PLAN_ENTITLEMENTS: Record<PlanTier, PlanEntitlements> = {
  FREE: {
    id: "FREE",
    label: "Free",
    credits: { amount: 10_000, mode: "lifetime" },
    maxFilesPerProject: 100,
    maxCommitsShown: 10,
    seats: 1,
    qa: "basic",
    fileReferences: false,
    codeSnippets: false,
    overview: "basic",
    prDigest: false,
    meetings: false,
    architecture: false,
    crossProject: false,
    generalChat: true,
    codebaseQa: true,
    indexDelayMs: 450,
  },
  BASIC: {
    id: "BASIC",
    label: "Pro",
    credits: { amount: 50_000, mode: "period", days: 30 },
    maxFilesPerProject: 500,
    maxCommitsShown: 30,
    /** Team invites enabled on Pro (Plus still gets more seats). */
    seats: 3,
    qa: "full",
    fileReferences: true,
    codeSnippets: true,
    overview: "full",
    prDigest: "limited",
    meetings: "limited",
    architecture: "limited",
    crossProject: false,
    generalChat: true,
    codebaseQa: true,
    /** Noticeably snappier than Free without matching Plus burst rate. */
    indexDelayMs: 120,
  },
  PRO: {
    id: "PRO",
    label: "Plus",
    credits: { amount: 150_000, mode: "period", days: 30 },
    maxFilesPerProject: 2_000,
    maxCommitsShown: 100,
    seats: 5,
    qa: "deep",
    fileReferences: true,
    codeSnippets: true,
    overview: "advanced",
    prDigest: true,
    meetings: true,
    architecture: true,
    crossProject: true,
    generalChat: true,
    codebaseQa: true,
    indexDelayMs: 40,
  },
};

export function getPlanEntitlements(plan: PlanTier | null | undefined) {
  return PLAN_ENTITLEMENTS[plan ?? "FREE"];
}

export function retrievalLevelForPlan(
  plan: PlanTier | null | undefined,
): RetrievalLevel {
  if (plan === "PRO") return "deep";
  if (plan === "BASIC") return "advanced";
  return "standard";
}

export function retrievalLabel(plan: PlanTier) {
  const level = retrievalLevelForPlan(plan);
  if (level === "deep") return "Deep";
  if (level === "advanced") return "Advanced";
  return "Standard";
}

export function reviewDepthForPlan(
  plan: PlanTier | null | undefined,
): ReviewDepth {
  if (plan === "PRO") return "full";
  if (plan === "BASIC") return "limited";
  return "basic";
}

export function planAllows(
  access: FeatureAccess,
  options?: { limitedOk?: boolean },
) {
  if (access === true) return true;
  if (access === "limited" && options?.limitedOk !== false) return true;
  return false;
}

/** Marketing / error copy label for a tier (BASIC → Pro, PRO → Plus). */
export function planDisplayLabel(plan: PlanTier | null | undefined) {
  return getPlanEntitlements(plan).label;
}

/**
 * Lowest paid tier that unlocks a FeatureAccess flag
 * (false → limited/true on BASIC or PRO).
 */
export function requiredPlanForFeature(
  feature: keyof Pick<
    PlanEntitlements,
    "prDigest" | "meetings" | "architecture"
  >,
): PlanTier {
  if (planAllows(PLAN_ENTITLEMENTS.BASIC[feature])) return "BASIC";
  return "PRO";
}

/** Lowest tier with seats > 1 (team invites). */
export function requiredPlanForSeats(): PlanTier {
  if (PLAN_ENTITLEMENTS.BASIC.seats > 1) return "BASIC";
  return "PRO";
}

/** Next tier that shows more commits than the current plan. */
export function nextPlanForMoreCommits(
  plan: PlanTier | null | undefined,
): PlanTier | null {
  const current = getPlanEntitlements(plan).maxCommitsShown;
  if (PLAN_ENTITLEMENTS.BASIC.maxCommitsShown > current) return "BASIC";
  if (PLAN_ENTITLEMENTS.PRO.maxCommitsShown > current) return "PRO";
  return null;
}

/** AI credit costs — capacity units, not 1-credit-per-question. */
export const AI_CREDIT_COSTS = {
  /** Short Free-tier Q&A (small context) */
  QA_BASIC: 80,
  /** Full Q&A with file refs */
  QA_FULL: 220,
  /** Deep multi-file Pro Q&A */
  QA_DEEP: 450,
  /** Per indexed file (summary + embed) */
  INDEX_PER_FILE: 25,
  OVERVIEW_BASIC: 400,
  OVERVIEW_FULL: 900,
  OVERVIEW_ADVANCED: 1_400,
  /** Limited architecture map (Pro) */
  ARCHITECTURE_LIMITED: 900,
  /** Full architecture analysis (Plus) */
  ARCHITECTURE: 1_600,
  MEETING: 2_500,
  DIGEST: 1_200,
  DIGEST_LIMITED: 600,
  /** Basic single-PR review on Free (diff plus standard retrieval) */
  PR_BASIC: 350,
  /** Deep single-PR analysis, Pro depth (affected systems + risks) */
  PR_DEEP_LIMITED: 700,
  /** Deep single-PR analysis, Plus depth (+ tests, regressions, history) */
  PR_DEEP_FULL: 1_500,
  CHANGELOG: 800,
  COMMIT_SUMMARY: 120,
} as const;

export function prReviewCost(depth: ReviewDepth) {
  if (depth === "full") return AI_CREDIT_COSTS.PR_DEEP_FULL;
  if (depth === "limited") return AI_CREDIT_COSTS.PR_DEEP_LIMITED;
  return AI_CREDIT_COSTS.PR_BASIC;
}

export function qaCostForDepth(depth: QaDepth) {
  if (depth === "deep") return AI_CREDIT_COSTS.QA_DEEP;
  if (depth === "full") return AI_CREDIT_COSTS.QA_FULL;
  return AI_CREDIT_COSTS.QA_BASIC;
}

export function overviewCostForDepth(depth: OverviewDepth) {
  if (depth === "advanced") return AI_CREDIT_COSTS.OVERVIEW_ADVANCED;
  if (depth === "full") return AI_CREDIT_COSTS.OVERVIEW_FULL;
  return AI_CREDIT_COSTS.OVERVIEW_BASIC;
}

export function architectureCostForAccess(access: FeatureAccess) {
  if (access === true) return AI_CREDIT_COSTS.ARCHITECTURE;
  if (access === "limited") return AI_CREDIT_COSTS.ARCHITECTURE_LIMITED;
  return 0;
}

export function indexCost(fileCount: number) {
  if (fileCount <= 0) return 0;
  return fileCount * AI_CREDIT_COSTS.INDEX_PER_FILE;
}

export class PlanForbiddenError extends Error {
  constructor(
    public readonly feature: string,
    public readonly requiredPlan: string,
  ) {
    super(
      `${feature} requires the ${requiredPlan} plan or higher. Upgrade in Settings.`,
    );
    this.name = "PlanForbiddenError";
  }
}
