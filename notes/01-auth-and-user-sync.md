# Feature: Auth & User Sync (hybrid)

> Status: `complete`  
> Touch points: middleware, sync-user, ensure-user, Auth0, GitHub OAuth, app session

## What is this?

Gitwork uses a **hybrid identity** model:

- **Google / email** → Auth0 (`@auth0/nextjs-auth0` v4)
- **GitHub** → direct GitHub OAuth (`/api/auth/github`) + signed app session cookie

After either path, the user is represented by a Prisma `User` row. GitHub API tokens from OAuth are stored **encrypted** (see [02-github-oauth.md](./02-github-oauth.md)).

## Why this?

- Avoid Auth0 GitHub social double-consent and Token Vault failures.
- Keep Google/email on Auth0.
- One GitHub authorize screen for login + `repo` access.

## How it works

1. **Public vs protected** — `middleware.ts` allows public paths plus `/api/auth/github` and `/api/auth/logout`. Access requires Auth0 session **or** `gitwork_session` app cookie.
2. **Google / email** — `/auth/login?connection=google-oauth2` (or database connection). Callback → `/sync-user` → `ensureDbUser`.
3. **GitHub** — `/api/auth/github?intent=login` → GitHub → callback creates/links `User`, encrypts access token, sets app session → `/sync-user`.
4. **Logout** — `/api/auth/logout` clears app session, then Auth0 `/auth/logout`.
5. **`getSessionUser`** — Auth0 session first (resolves `auth0Sub` → `User.id`), else app session.
6. **Account linking** — If Google email already exists (e.g. prior GitHub login), `ensureDbUser` sets `User.auth0Sub` on that row instead of creating a second user (avoids unique-email 500s).
7. **tRPC** — `protectedProcedure` uses `getSessionUser()`.

```
Google/email → Auth0 session → User(id=sub or linked cuid via auth0Sub)
GitHub → app session → User(id=cuid, githubUserId=…)
Both → encrypted GITHUB UserApiToken when OAuth/PAT saved
```

## Key files

| Path | Role |
|------|------|
| `src/lib/auth0-client.ts` | Auth0 client only (middleware-safe, no Prisma) |
| `src/lib/auth0.ts` | Unified `getSessionUser` (+ Auth0 `sub` → DB id) |
| `src/lib/app-session.ts` | Signed GitHub-native session JWT cookie |
| `src/middleware.ts` | Dual session gate |
| `src/app/api/auth/github/*` | Direct GitHub OAuth |
| `src/app/api/auth/logout/route.ts` | Clear both sessions |
| `src/lib/ensure-user.ts` | Upsert/link profile into Prisma |
| `src/app/sync-user/*` | Post-auth redirect (errors returned, not thrown) |

## Data model

- `User.id` — Auth0 `sub` for first-time Auth0 users; cuid for GitHub-native users
- `User.auth0Sub` — Auth0 `sub` when linked to an existing (e.g. GitHub) row
- `User.githubUserId` — optional unique GitHub numeric id
- `User.emailAdress` — unique email (schema spelling)

## Env

- Auth0: `AUTH0_*`, `APP_BASE_URL`
- GitHub OAuth: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
- Encryption: `TOKEN_ENCRYPTION_KEY`
- Disable Auth0 GitHub social connection for this app

## Developer notes

- Prefer `settings.getProfile` (or server session) over Auth0 `useUser` for UI that must work for GitHub-native users.
- Email field is `emailAdress` (typo in schema).

## Related features

- [02-github-oauth.md](./02-github-oauth.md)
- [12-team-invites.md](./12-team-invites.md)
- [14-trpc-and-data-layer.md](./14-trpc-and-data-layer.md)
