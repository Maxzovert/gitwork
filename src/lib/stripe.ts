import Stripe from "stripe";

import { PLAN_ENTITLEMENTS } from "@/lib/plans";

/** One-time AI credit top-ups (do not change plan entitlements). */
export const CREDIT_PACKS = [
  {
    id: "topup_10k",
    name: "10k credits",
    credits: 10_000,
    amountCents: 1_200,
    description: "Add 10,000 AI credits to your balance",
  },
  {
    id: "topup_50k",
    name: "50k credits",
    credits: 50_000,
    amountCents: 4_500,
    description: "Add 50,000 AI credits to your balance",
  },
  {
    id: "topup_150k",
    name: "150k credits",
    credits: 150_000,
    amountCents: 9_900,
    description: "Add 150,000 AI credits to your balance",
  },
] as const;

export type CreditPackId = (typeof CREDIT_PACKS)[number]["id"];

/**
 * Paid plan checkout catalog. Local amounts come from billing-currency.ts
 * based on the user’s preferred country.
 */
export const PLAN_PRODUCTS = [
  {
    id: "pro_30d",
    plan: "BASIC" as const,
    name: "Pro — 30 days",
    description: `${PLAN_ENTITLEMENTS.BASIC.credits.amount.toLocaleString("en-US")} credits / 30 days · 500 files · full Q&A`,
  },
  {
    id: "plus_30d",
    plan: "PRO" as const,
    name: "Plus — 30 days",
    description: `${PLAN_ENTITLEMENTS.PRO.credits.amount.toLocaleString("en-US")} credits / 30 days · 2,000 files · deep Q&A · meetings`,
  },
] as const;

export type PlanProductId = (typeof PLAN_PRODUCTS)[number]["id"];

export function getCreditPack(packId: string) {
  return CREDIT_PACKS.find((pack) => pack.id === packId) ?? null;
}

export function getPlanProduct(productId: string) {
  return PLAN_PRODUCTS.find((product) => product.id === productId) ?? null;
}

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new Error(
      "Stripe is not configured. Set STRIPE_SECRET_KEY in your environment.",
    );
  }
  return new Stripe(key);
}

export function isStripeConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function appBaseUrl() {
  return (
    process.env.APP_BASE_URL?.trim() ||
    process.env.APP_URL?.trim() ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
}
