# Feature: Account settings & encrypted tokens

> Status: `complete`  
> Added: 2026-09-16  
> Owners / touch points: `src/app/(protected)/settings/page.tsx`, `src/server/api/routers/settings.ts`, `src/lib/token-crypto.ts`

## What is this?

Per-user **Settings** page for notification preferences and storing API tokens (GitHub, Gemini, AssemblyAI, custom). Secrets are encrypted with AES-256-GCM before they hit Postgres; the UI only ever shows the last four characters.

## Why this?

- Users need a place for account preferences without leaving the app shell.
- Auth0 GitHub OAuth is not always available; a stored GitHub PAT unblocks private repos and indexing.
- Plaintext secrets in the DB are unacceptable — encryption at rest for user-supplied tokens is required.

## How it works

1. Sidebar → `/settings` (requires at least one project; zero-project users are sent to `/create`).
2. Notifications: `settings.getSettings` / `settings.updateSettings` upsert `UserSettings`.
3. Tokens: `settings.addToken` encrypts with `TOKEN_ENCRYPTION_KEY`, stores ciphertext/iv/authTag + `lastFour`; `listTokens` never returns plaintext; `deleteToken` removes the row.
4. Danger zone: owners soft-delete the active project; deleting the last project redirects to `/create`.
5. `getStoredGithubPat` decrypts the newest `GITHUB` token for `requireUserGithubToken` / `resolveProjectGithubToken` when Auth0 GitHub has no token.

```
/settings UI
  → tRPC settings.*
    → token-crypto (AES-256-GCM)
      → UserSettings / UserApiToken (Prisma)
```

## Key files

| Path | Role |
|------|------|
| `src/app/(protected)/settings/page.tsx` | Settings UI |
| `src/server/api/routers/settings.ts` | tRPC + `getStoredGithubPat` |
| `src/lib/token-crypto.ts` | Encrypt / decrypt helpers |
| `src/lib/github-auth.ts` | Falls back to stored GitHub PAT |
| `src/app/(protected)/app-sidebar.tsx` | Nav link |
| `prisma/schema.prisma` | `UserSettings`, `UserApiToken`, `ApiTokenProvider` |

## Data model

- `UserSettings` — 1:1 with `User`; boolean notification flags.
- `UserApiToken` — many per user; `ciphertext`, `iv`, `authTag`, `lastFour`, `provider`.
- `ApiTokenProvider`: `GITHUB` | `GEMINI` | `ASSEMBLYAI` | `CUSTOM`.

## tRPC / API surface

- `settings.getSettings` / `updateSettings` — authenticated user only.
- `settings.listTokens` / `addToken` / `deleteToken` — authenticated; tokens scoped by `userId`.
- Plaintext never leaves the server after `addToken`.

## Env & dependencies

- `TOKEN_ENCRYPTION_KEY` — 64-char hex (32 bytes) or exactly 32 UTF-8 bytes. Generate: `openssl rand -hex 32`.
- Validated optionally in `src/env.js`; encrypt throws if missing.

## Developer notes

- Rotating `TOKEN_ENCRYPTION_KEY` invalidates existing ciphertext — re-add tokens after a key change.
- Only GitHub provider tokens are consumed by `github-auth` today; other providers are stored for future use.
- Prefer Auth0 GitHub connection when present; stored PAT is a fallback (and preferred for shared-project owner credentials).

## Related features

- [02-github-oauth.md](./02-github-oauth.md)
- [13-app-shell-and-navigation.md](./13-app-shell-and-navigation.md)
- [15-env-and-external-services.md](./15-env-and-external-services.md)
