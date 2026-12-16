# Feature: Env & External Services

> Status: `complete`  
> Touch points: `src/env.js`, service clients, local webhook tunnels

## What is this?

Cross-cutting map of **environment variables** and **third-party services** Gitwork depends on, and how they connect to features.

## Why this?

Most feature bugs in local/prod are missing keys, wrong scopes, or unreachable webhook URLs — not application logic.

## How it works (service map)

| Service | Used for | Primary code |
|---------|----------|--------------|
| Auth0 | Auth + GitHub connection tokens | middleware, auth0, ensure-user, github-auth |
| PostgreSQL + pgvector | App data + embeddings | prisma, db, github-loader, askQuestion |
| Google Gemini | Summaries, embeddings, Q&A, digests, overview, changelogs | `src/lib/gemini.ts` |
| GitHub API (Octokit) | Repos, commits, PRs, issues, releases, webhooks | `src/lib/github*.ts` |
| Cloudinary | Meeting audio hosting | `src/lib/cloudinary.ts` |
| AssemblyAI | Transcription + auto chapters | `src/lib/assembly.ts` |

## Validated in `src/env.js` (server)

- `DATABASE_URL` (required)
- `NODE_ENV`
- `APP_URL` (optional but **required for webhooks**)
- `GITHUB_TOKEN` (optional fallback)
- `TOKEN_ENCRYPTION_KEY` (optional at build; **required** to add/decrypt user API tokens — 64-char hex)

Prisma also reads `DIRECT_URL` from the schema (not validated in `env.js`). Use the same value as `DATABASE_URL` for local Postgres; on Neon set it to the **non-pooler** host.

Auth0 keys (`AUTH0_DOMAIN`, `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`, `AUTH0_SECRET`, `APP_BASE_URL`) and other service keys are read via `process.env` — add them to `env.js` when you want build-time validation.

## Neon / Vercel database

| Var | Value |
|-----|--------|
| `DATABASE_URL` | Pooler host (`…-pooler…`) with `?sslmode=require&pgbouncer=true` |
| `DIRECT_URL` | Direct host (no `-pooler`) for `prisma db push` / migrate |

Missing `pgbouncer=true` on the pooler URL commonly causes opaque Prisma failures → `/sync-user` 500s under serverless.

`schema.prisma` sets `binaryTargets = ["native", "rhel-openssl-3.0.x"]` so clients generated on GitHub Actions (debian) still include the engine Vercel needs (rhel). After changing targets, run `npx prisma generate` and redeploy.

## Local webhook tip

Set `APP_URL` to a tunnel URL pointing at your Next server so GitHub can deliver pushes to `/api/webhooks/github`.

## Developer notes

- `SKIP_ENV_VALIDATION=1` skips `env.js` checks (Docker builds).
- Keep `.env.example`, the root README, and the matching feature note synchronized when adding an environment variable.
- Never commit secrets; `.env` stays local.

## Related features

- [07-github-webhooks.md](./07-github-webhooks.md)
- [02-github-oauth.md](./02-github-oauth.md)
- [04-indexing-and-embeddings.md](./04-indexing-and-embeddings.md)
- [08-meetings-pipeline.md](./08-meetings-pipeline.md)
- [17-account-settings-encrypted-tokens.md](./17-account-settings-encrypted-tokens.md)
- [18-release-drafting.md](./18-release-drafting.md)
