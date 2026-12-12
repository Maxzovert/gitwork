# Gitwork Security Audit Report

**Date:** 2026-11-30  
**Scope:** Application source at `d:\Projects\gitwork` (local / authorized staging only)  
**Auditor role:** Senior Application Security Engineer (static review + targeted remediation + unit tests)

---

## 1. Security architecture overview

| Layer | Technology |
|-------|------------|
| Framework | Next.js **15.3.9** App Router |
| Auth | Hybrid: **Auth0** (`@auth0/nextjs-auth0` v4) for Google/email; **direct GitHub OAuth** + HS256 `gitwork_session` cookie |
| API | tRPC v11 (`protectedProcedure` → `getSessionUser`) + Route Handlers |
| DB | PostgreSQL + Prisma; pgvector for embeddings |
| Payments | Stripe Checkout + webhook |
| Uploads | Client-side Cloudinary unsigned upload (meetings) |
| Edge gate | `src/middleware.ts` (Auth0 session **or** app session) |

```mermaid
flowchart TB
  client[Browser] --> mw[middleware]
  mw -->|public| pub["/ auth sign-in webhooks"]
  mw -->|session required| app[App pages and APIs]
  app --> auth0[Auth0 session]
  app --> appsess[gitwork_session JWT]
  app --> trpc[tRPC protectedProcedure]
  trpc --> access[requireProjectMember or Owner]
  access --> db[(Postgres)]
  webhooks[GitHub Stripe webhooks] -->|HMAC or Stripe sig| handlers[Route handlers]
```

**Tenant model:** Projects via `userToProject` (`OWNER` / `MEMBER`). Invites are link-based tokens.

---

## 2. Areas inspected

- Middleware and public path allowlist
- Auth0 + GitHub OAuth callbacks, app-session JWT, logout
- `ensureDbUser` email linking
- tRPC routers (`project`, `settings`, `billing`, `post`)
- Server Actions (`askQuestion`, auth actions, sync-user)
- Webhooks (GitHub HMAC, Stripe `constructEvent`)
- Raw SQL (`$queryRawUnsafe` / embeddings)
- Cloudinary meeting upload path
- Env / `NEXT_PUBLIC_*` / `next.config.js` headers
- Dependency advisories (`npm audit`)

---

## 3. Attack surface inventory

| Surface | Path / module | Notes |
|---------|---------------|-------|
| Auth0 SDK | `/auth/*` | Cookie session |
| GitHub OAuth | `/api/auth/github`, `/callback` | State JWT cookie |
| Logout | `GET /api/auth/logout` | Clears app session → Auth0 logout |
| tRPC | `/api/trpc/*` | Per-procedure auth |
| Process meeting | `POST /api/process-meeting` | Credits + AssemblyAI |
| Webhooks | `/api/webhooks/github`, `/api/webhooks/stripe` | Public + signature |
| Server action | `askQuestion` | Membership + credits |
| Uploads | Cloudinary unsigned (browser) | Public preset |

---

## 4. Issues discovered and remediation

### Fixed in this pass

| ID | Severity | Issue | Impact | Fix |
|----|----------|-------|--------|-----|
| A1 | **High** | Unverified GitHub email used for account linking (`emails[0]` fallback) | Account takeover of victim email | `fetchGithubProfile` only accepts **verified** emails |
| A2 | **High** | Auth0 email linking without `email_verified` | Same | `ensureDbUser` rejects `emailVerified === false` |
| A3 | **High** | Open redirect via `/\evil.com` in `returnTo` / `redirect_url` | Phishing / token theft UX | Shared `safeReturnTo` normalizes `\` and blocks unsafe paths |
| A4 | **High** | `getQuestions` returned full `User` row | Leak of `auth0Sub`, `githubUserId`, `credits` | Narrow `select` on user |
| A5 | **Medium** | `requireUserGithubToken` fell back to server `GITHUB_TOKEN` | Confused deputy / cross-tenant repo access | Fallback **dev-only** |
| A6 | **Medium** | Webhook project match used substring `includes` | Webhook DoS / wrong project | Exact `repoUrlsMatch` only; require `webhookSecret` |
| A7 | **Medium** | `process-meeting` trusted client `meetingUrl` | SSRF / arbitrary transcription | Use DB `meeting.meetingUrl`; HTTPS Cloudinary allowlist; block re-process |
| A8 | **Medium** | Stripe grant on `status===complete` even if unpaid | Free credits | Require `payment_status === "paid"` |
| A9 | **Medium** | Missing security headers | XSS/clickjacking/MIME sniff | Headers + CSP in `next.config.js`; `poweredByHeader: false` |
| A10 | **Low** | JWT verify without pinned alg; short secret padding | Weak session crypto | Pin `HS256`; reject secrets &lt; 32 chars; stop zero-padding |
| A11 | **Low** | GitHub login overwrote `emailAdress` on existing `githubUserId` | Email pre-claim | Stop overwriting email on that path |

### Remaining risks (not fully fixed this pass)

| ID | Severity | Issue | Recommendation |
|----|----------|-------|----------------|
| R1 | **High** (deps) | `npm audit`: Sentry tunnel middleware bypass, axios, langchain, tRPC advisories | Upgrade `@sentry/nextjs`, `@trpc/*`, `axios`; consider removing `tunnelRoute` until patched |
| R2 | **Medium** | Unsigned Cloudinary upload + public preset | Signed uploads, restrict preset MIME/size in Cloudinary console |
| R3 | **Medium** | Invite links never expire / not email-bound | Set `expiresAt`, optional email binding, single-use |
| R4 | **Medium** | No app-level rate limits on login/tRPC/AI | Edge rate limit (Vercel/Upstash) on auth + expensive mutations |
| R5 | **Low** | GET logout CSRF (session logout) | Prefer POST + CSRF for logout |
| R6 | **Low** | Shared Auth0/app-session secret if `APP_SESSION_SECRET` unset | Set dedicated `APP_SESSION_SECRET` in production |
| R7 | **Low** | Stripe grant idempotency lacks unique DB constraint | Unique index on `(reason, referenceId)` for GRANT |
| R8 | **Info** | Auth0 password policy / MFA / verification | Enforce in Auth0 tenant (email verification required) |

---

## 5. Files modified

- `src/lib/safe-return-to.ts` (new)
- `src/lib/safe-return-to.test.ts` (new)
- `src/lib/github-url.security.test.ts` (new)
- `src/lib/github-oauth.ts`
- `src/lib/github-auth.ts`
- `src/lib/github-webhook.ts`
- `src/lib/app-session.ts`
- `src/lib/auth0.ts`
- `src/lib/ensure-user.ts`
- `src/app/sign-in/page.tsx`, `src/app/sign-up/page.tsx`
- `src/app/(auth)/actions.ts`
- `src/app/api/auth/github/route.ts`
- `src/app/api/auth/github/callback/route.ts`
- `src/app/api/process-meeting/route.ts`
- `src/app/api/webhooks/stripe/route.ts`
- `src/server/api/routers/project.ts`
- `next.config.js`
- `package.json` (vitest scripts)

---

## 6. Tests executed

| Test | Result |
|------|--------|
| `npx vitest run` — `safeReturnTo` open-redirect cases | **7/7 passed** |
| `npx vitest run` — `repoUrlsMatch` substring rejection | **passed** |
| `npx tsc --noEmit` | **passed** |
| `npm audit` (production omit=dev) | **Reported multiple High/Critical dependency advisories** (see R1) |

**Not executed (environment limits):** Playwright E2E, ZAP/Burp DAST, Gitleaks, Semgrep, Trivy, live Auth0/GitHub exploit against production.

---

## 7. Manual verification checklist (staging)

1. Sign in with Google unverified email → should block until verified (Auth0 must send `email_verified`).
2. GitHub login with only unverified emails → error, no account link.
3. Open `/sign-in?redirect_url=/\evil.com` → lands on `/sync-user` after auth, not external host.
4. Member calls `getQuestions` → response must not include `auth0Sub` / `githubUserId` / `credits`.
5. Production: create project without connecting GitHub → must fail (no env token fallback).
6. Re-run completed meeting process → 409.
7. Stripe unpaid/async session → no credits until `paid`.

---

## 8. Production deployment recommendations

1. Set **`APP_SESSION_SECRET`** (≥32 chars, distinct from `AUTH0_SECRET`).
2. Auth0: require **email verification**; disable unused connections; review Allowed Callback/Logout URLs.
3. Upgrade vulnerable packages (Sentry, tRPC, axios) and re-run `npm audit`.
4. Review Sentry **`tunnelRoute: "/monitoring"`** vs GHSA middleware-bypass advisory after upgrade.
5. Harden Cloudinary upload preset (formats, size, folder ACL).
6. Add rate limiting for `/auth/*`, `/api/trpc`, and AI mutations.
7. Rotate any secrets that were ever committed to local `.env` copies shared outside the team.
8. Enable Prisma migrations with unique constraint for Stripe `referenceId` grants.

---

## 9. Security score (methodology)

**Score: 6.5 / 10** (improved from an estimated ~4.5 pre-remediation for app-layer authz/linking).

**Methodology:** Weighted judgment of (auth/session design, access control, injection, secrets, headers, dependencies, tests).  
**Limitations:** No DAST; dependency Criticals still open; Cloudinary and Auth0 tenant settings are operational controls outside the repo; score is **not** a compliance certification.

---

## 10. Next incremental work

1. Patch dependency Critical/High (Sentry tunnel, axios, tRPC).
2. Signed Cloudinary uploads + server URL allowlist already started for meetings.
3. Invite expiry + email binding.
4. Playwright authz suite (cross-user project IDOR).
5. Unique DB constraint for credit GRANT `referenceId`.
