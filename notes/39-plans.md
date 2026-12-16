# Feature: Free / Pro / Plus entitlements

> Status: `complete`  
> Touch points: plans.ts, project gates, Q&A depth, invites/seats, Stripe plan products

## What is this?

Product plans gate **features and limits**, independent of the AI credit pool. Same Q&A button on all plans — depth and evidence differ (Free shorter / no file chips; Plus deep multi-file + snippets).

## Why this?

Project count is a poor gate. Prefer files, commits shown, seats, and feature availability. Credits handle AI metering.

## How it works

Display names: **Free** / **Pro** / **Plus** (DB enums remain `FREE` / `BASIC` / `PRO`).

| | Free | Pro | Plus |
|--|------|-------|-----|
| Projects | Unlimited | Unlimited | Unlimited |
| Files / project | 100 | 500 | 2,000 |
| Commits shown | 10 | 30 | 100 |
| Q&A | Basic | Full | Deep |
| File refs / snippets | No | Yes | Yes |
| Overview | Basic | Full | Advanced |
| PR digest | No | Limited | Yes |
| Meetings | No | Limited | Yes |
| Architecture | No | Limited | Yes |
| Cross-project | No | No | Yes |
| Seats | 1 | 1 | 5 |

Enforcement: `getPlanEntitlements` / `planAllows` in indexing caps, askQuestion depth, digests, meetings, invite/accept seat checks. Stripe `pro_30d` / `plus_30d` call `applyPlanPurchase`.

## Key files

| Path | Role |
|------|------|
| `src/lib/plans.ts` | `PLAN_ENTITLEMENTS` |
| `src/lib/plan-comparison.ts` | public/credits comparison rows |
| `src/components/plan-comparison-table.tsx` | tabular Free/Basic/Pro UI |
| `src/app/pricing/page.tsx` | public `/pricing` |
| `src/app/landing-page.tsx` | `#pricing` section |
| `src/app/(protected)/settings/page.tsx` | credits plan table |
| `src/lib/github-loader.ts` | file cap per plan |
| `src/app/(protected)/dashboard/action.ts` | Q&A depth + cost |
| `src/server/api/routers/project.ts` | digests, overview, meetings, seats |
| `src/lib/stripe.ts` | plan checkout products |

## Data model

- `PlanTier` enum on `User.plan`

## Env

Uses Stripe keys from credits/billing notes.

## Developer notes

Credit amounts are a starting hypothesis — finalize after measuring real token/API cost in beta.

## Related features

- [22-credits.md](./22-credits.md)
- [12-team-invites.md](./12-team-invites.md)
