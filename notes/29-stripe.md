# Feature: Stripe checkout catalog

> Status: `complete`  
> Touch points: `src/lib/stripe.ts`, billing router, buy dialog

## What is this?

Catalog of **plan products** (`basic_30d`, `pro_30d`) and **credit top-ups** (`topup_10k/50k/150k`) sold via Stripe Checkout `price_data`.

## Why this?

Plans buy entitlements + period allotment; top-ups only add AI capacity without changing the plan.

## How it works

`billing.getCatalog` exposes products. `createCheckoutSession` accepts discriminated `kind: "plan" | "credits"`. Success URL: `/settings?credits=success`.

## Key files

| Path | Role |
|------|------|
| `src/lib/stripe.ts` | packs, plan products, client |
| `src/server/api/routers/billing.ts` | tRPC |

## Env

`STRIPE_SECRET_KEY`, `APP_BASE_URL`

## Related features

- [22-credits.md](./22-credits.md)
- [30-webhooks-stripe.md](./30-webhooks-stripe.md)
