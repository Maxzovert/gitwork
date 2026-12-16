# Feature: Stripe webhook fulfillment

> Status: `complete`  
> Touch points: `src/app/api/webhooks/stripe/route.ts`

## What is this?

Verifies `checkout.session.completed` (paid only) and either `applyPlanPurchase` (`metadata.type=plan`) or `grantCredits` (top-up). Idempotent on Stripe session id.

## Why this?

Credits/plan must only change after confirmed payment.

## How it works

1. Verify signature with `STRIPE_WEBHOOK_SECRET`
2. Require `payment_status === "paid"`
3. Plan → set `User.plan` + period allotment; credits → increment balance

## Key files

| Path | Role |
|------|------|
| `src/app/api/webhooks/stripe/route.ts` | handler |
| `src/lib/credits.ts` | `applyPlanPurchase`, `grantCredits` |

## Env

`STRIPE_WEBHOOK_SECRET`, `STRIPE_SECRET_KEY`

## Related features

- [22-credits.md](./22-credits.md)
- [29-stripe.md](./29-stripe.md)
