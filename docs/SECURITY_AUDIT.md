# Gitwork Security Audit Report

**Date:** 2026-03-09  
**Scope:** Main app (`gitwork/`) and admin app (`admin/`)  
**Objective:** Production readiness against SaaS authz bypass, GitHub credential abuse, and payment manipulation.

## Architecture summary

- Auth: Auth0 sessions + `gitwork_session` HS256 JWTs (GitHub OAuth / demo)
- API: tRPC `protectedProcedure` + membership helpers
- Secrets: AES-256-GCM user tokens (`TOKEN_ENCRYPTION_KEY`)
- Billing: Stripe Checkout one-time payments → local `PaymentOrder` fulfillment
- Admin: allowlisted email + shared password (throttled); SSO/MFA still recommended

## Critical findings

| ID | Finding | Status |
|----|---------|--------|
| C1 | Paid plans auto-renewed forever via `ensureCreditPeriod` | **Fixed** — expire to FREE |
| C2 | Sentry captured HTTP bodies / stack vars (PATs, OAuth secrets) | **Fixed** — bodies off + redaction |

## High findings

| ID | Finding | Status |
|----|---------|--------|
| H1 | Banned users retained API access | **Fixed** — ban check in tRPC + meeting API |
| H2 | `webhookSecret` leaked via project membership/mutations | **Fixed** — public selects / DTOs |
| H3 | Concurrent checkout confirm could double-grant | **Fixed** — `PaymentOrder` claim |
| H4 | Auth0 email link accepted missing `emailVerified` | **Fixed** — require `=== true` |
| H5 | Admin login enumerable / unthrottled shared password | **Mitigated** — uniform errors + throttle; SSO still open |
| H6 | tRPC logger could print PATs | **Fixed** — redacting logger |
| H7 | Production `GITHUB_TOKEN` confused-deputy fallback | **Fixed** — dev-only |
| H8 | Dependency advisories | **Open** — run `npm audit` / upgrade cadence |

## Medium / low (selected)

| Area | Status |
|------|--------|
| Payment provider abstraction | **Done** — `src/lib/payments/*` + Stripe adapter |
| Amount/currency verify on fulfill | **Done** |
| Invite default expiry (72h) | **Done** |
| Seat accept race | **Mitigated** — `FOR UPDATE` |
| Incremental file quota | **Fixed** |
| Releases require paid plan / OWNER for tags | **Done** |
| Token AAD + keyVersion | **Done** |
| GitHub URL canonicalization | **Done** |
| Demo-login / admin / invite rate limits | **Done** (in-memory) |
| Signed Cloudinary uploads | **Done** (unsigned preset fallback remains) |
| Session version on ban/password reset | **Done** |
| GET logout CSRF | **Mitigated** — POST preferred; GET kept for legacy |
| GitHub App auth | **ADR only** — `docs/adr/001-github-app-auth.md` |
| Full Redis rate limits / admin SSO MFA | **Remaining** |
| Recurring Stripe Subscriptions | **Remaining** (product choice) |

## Fixed vulnerability list (this pass)

1. Plan period expiry → FREE (no silent refill)
2. Sentry secret exfiltration defaults
3. Ban enforcement on APIs
4. Webhook secret response scrubbing
5. PaymentOrder idempotent fulfillment + amount checks
6. Strict Auth0 email verification for linking
7. Admin login throttle + uniform errors
8. tRPC input redaction
9. Production server PAT fallback removed
10. GitHub token validate-on-save + AAD encryption
11. Canonical GitHub URLs; invite expiry; OWNER tag/release; changelog plan gate
12. Meeting URL host hardening; Cloudinary signing endpoint
13. Session version invalidation

## Redis (Upstash)

See [`docs/redis.md`](redis.md). Rate limits, fulfill locks, OAuth state, and session-version cache use Upstash when configured.

## Remaining security risks

- Shared admin password (replace with SSO + MFA)
- Redis optional locally; production should set Upstash env vars
- Unsigned Cloudinary preset still usable as fallback
- Country self-select still drives local price (monitor abuse)
- Historical premium content readable after downgrade (by design for now)
- npm audit high advisories not yet upgraded
- GitHub App not implemented
- No immutable `AuditEvent` ledger yet

## New security tests

- `src/lib/security.hardening.test.ts`
- `src/lib/payments/fulfill.security.test.ts`
- Existing: `src/lib/github-url.security.test.ts`

Tooling guide: `docs/security-tooling.md`

## Files modified (primary)

- `src/lib/credits.ts`, `src/lib/payments/**`, `src/lib/fulfill-stripe-checkout.ts`
- `src/server/api/trpc.ts`, `project-access.ts`, `routers/project.ts`, `routers/billing.ts`, `routers/settings.ts`
- `src/lib/github-auth.ts`, `github-url.ts`, `token-crypto.ts`, `github-oauth-token.ts`
- `src/lib/sentry-privacy.ts`, Sentry configs, `src/trpc/react.tsx`
- `src/app/api/process-meeting/route.ts`, `auth/demo-login`, `auth/logout`, `cloudinary/sign`, `webhooks/stripe`
- `prisma/schema.prisma` (+ admin copy)
- `admin/src/lib/auth.ts`, `actions.ts`, `env.ts`, `rate-limit.ts`
- Docs: `SECURITY_AUDIT.md`, `security-tooling.md`, `adr/001-github-app-auth.md`

## Deployment / environment changes

```bash
cd gitwork
npm run db:push          # PaymentOrder, sessionVersion, token keyVersion/githubLogin
npx prisma generate
cd ../admin
npx prisma generate
```

**Required / recommended env**

| Variable | Notes |
|----------|-------|
| `TOKEN_ENCRYPTION_KEY` | 64-char hex; never store next to ciphertext in DB dumps without KMS |
| `APP_SESSION_SECRET` | ≥32 chars; dedicated from Auth0 secret |
| `STRIPE_SECRET_KEY` | Server only |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` required in production |
| `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | For signed uploads |
| Remove prod reliance on `GITHUB_TOKEN` | Owners must connect OAuth/PAT |

**Post-deploy**

1. Rotate GitHub client secret + any PATs if Sentry previously ingested bodies
2. Rotate project `webhookSecret` values (or re-register webhooks)
3. Confirm Stripe webhook endpoint + both checkout events
4. Verify a user with past `creditPeriodEndsAt` downgrades to Free

## Production security checklist

- [ ] `db:push` / migrate applied
- [ ] Sentry body capture disabled in all environments
- [ ] Stripe webhook secret configured and verified
- [ ] No production `GITHUB_TOKEN` used for tenant repos
- [ ] `TOKEN_ENCRYPTION_KEY` and `APP_SESSION_SECRET` set (≥32)
- [ ] Cloudinary signed uploads configured
- [ ] Admin password rotated; throttle verified; MFA roadmap scheduled
- [ ] `npm audit` reviewed; critical deps upgraded
- [ ] Gitleaks + Semgrep run on release branch
- [ ] Staging ZAP pass completed
- [ ] Ban a test user and confirm tRPC returns FORBIDDEN
- [ ] Confirm expired plan → Free; repurchase works
- [ ] Concurrent checkout confirm grants once
