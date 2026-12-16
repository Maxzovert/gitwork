# Feature: AI credits + Stripe

> Status: `complete`  
> Touch points: credits.ts, plans.ts, Stripe checkout, sidebar, Settings

## What is this?

AI **credits** are an internal capacity unit for Gemini/Assembly work — not a question counter. Plan **entitlements** (files, features, seats, Q&A depth) are separate. Projects are unlimited; zero credits only blocks new AI work (never deletes repos or saved outputs).

## Why this?

Separate “what you can do” (plan) from “how much AI you can burn” (credits). Variable cost by complexity: Free Q&A is cheaper than deep multi-file Pro reasoning.

## How it works

**Allotments (hypothesis — tune after beta cost measurement):**

| Plan | Credits |
|------|---------|
| Free | 10,000 lifetime |
| Pro | 50,000 / 30 days |
| Plus | 150,000 / 30 days |

**Example spend (capacity units):**

| Op | Cost |
|----|------|
| Q&A basic / full / deep | 80 / 220 / 450 |
| Index | 25 × files |
| Overview basic / full / advanced | 400 / 900 / 1,400 |
| Meeting | 2,500 |
| Digest limited / full | 600 / 1,200 |
| Changelog | 800 |
| Commit summary (miss) | 120 |

**Checkout:**

1. Sidebar / Settings → Plans & credits dialog  
2. `billing.createCheckoutSession` with `kind: "plan"` or `kind: "credits"`  
3. Webhook: plan → `applyPlanPurchase`; top-up → `grantCredits` (idempotent on session id)

Period refresh: `ensureCreditPeriod` resets BASIC/PRO allotment when `creditPeriodEndsAt` passes. FREE never auto-wipes.

## Key files

| Path | Role |
|------|------|
| `src/lib/plans.ts` | entitlements + `AI_CREDIT_COSTS` |
| `src/lib/credits.ts` | spend / refund / grant / period / plan purchase |
| `src/lib/stripe.ts` | plan products + top-up packs |
| `src/server/api/routers/billing.ts` | catalog + checkout |
| `src/app/api/webhooks/stripe/route.ts` | fulfill |
| `src/components/buy-credits-dialog.tsx` | plans + top-ups UI |

## Data model

- `User.credits`, `User.plan`, `User.creditPeriodEndsAt`
- `CreditTransaction` / `CreditReason` including `PLAN_ALLOTMENT`, `GRANT`

## Env

- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`
- `APP_BASE_URL` / `APP_URL`

## Developer notes

- Local webhook: `stripe listen --forward-to localhost:3000/api/webhooks/stripe`
- Cached commit summaries do not re-charge
- Out-of-credits: toast / 402 — data retained

## Related features

- [39-plans.md](./39-plans.md)
- [20-incremental-indexing.md](./20-incremental-indexing.md)
- [21-multi-turn-qa.md](./21-multi-turn-qa.md)
