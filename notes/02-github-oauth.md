# Feature: GitHub OAuth Connection

> Status: `complete`  
> Touch points: github-oauth routes, github-auth, encrypted UserApiToken, create-project onboarding

## What is this?

Gitwork uses **direct GitHub OAuth** (not Auth0 GitHub social) for repository API access and for “Continue with GitHub” login. Access tokens are always stored **encrypted** (AES-256-GCM) in `UserApiToken`. Google/email identity stays on Auth0.

## Why this?

- Auth0 GitHub social caused double consent and Token Vault failures (`getAccessTokenForConnection` never yielded a usable API token).
- One GitHub authorize screen can grant identity scopes + `repo`.
- Privacy: never persist plaintext GitHub tokens.

## How it works

1. **Continue with GitHub** → `/api/auth/github?intent=login` → GitHub authorize (`repo read:user user:email`) → callback encrypts token → app session cookie → `/sync-user`.
2. **Connect GitHub** (onboarding / Google users) → `/api/auth/github?intent=connect&returnTo=/create` → same OAuth → encrypt token onto existing user → back to create.
3. `getStoredGithubPat` decrypts the newest `UserApiToken` with `provider: GITHUB`.
4. `listGithubRepos` / Octokit use that decrypted token (or optional env `GITHUB_TOKEN` for local/dev).
5. Inline PAT form on onboarding still uses `settings.addToken` (also encrypted).
6. Create onboarding remains 4 steps: Welcome → Connect GitHub → Repository → Review (Skip + PAT fallback).

```
GitHub OAuth App
  → access_token (memory only)
    → encryptSecret → UserApiToken
      → getStoredGithubPat → Octokit
```

## Key files

| Path | Role |
|------|------|
| `src/app/api/auth/github/route.ts` | Start OAuth |
| `src/app/api/auth/github/callback/route.ts` | Exchange code, encrypt token, session |
| `src/lib/github-oauth.ts` | Authorize URL, token exchange, profile |
| `src/lib/github-oauth-token.ts` | `upsertEncryptedGithubToken` |
| `src/lib/github-auth.ts` | Status + list helpers (decrypt path only) |
| `src/lib/app-session.ts` | GitHub-native signed session cookie |
| `src/lib/token-crypto.ts` | AES-256-GCM |

## Env & dependencies

- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`
- Callback: `{APP_BASE_URL}/api/auth/github/callback`
- `TOKEN_ENCRYPTION_KEY` (required to store tokens)
- Optional `GITHUB_TOKEN` for local fallback
- **Disable Auth0 GitHub social** for this application

## Developer notes

- Never log access tokens. Never return them to the client.
- `signedInWithGithub` on the session means GitHub-native login (or legacy Auth0 `github|` sub); `hasToken` means a valid encrypted token (or env fallback).
- Shared projects: prefer owner’s encrypted GitHub token via `resolveProjectGithubToken`.

## Related features

- [01-auth-and-user-sync.md](./01-auth-and-user-sync.md)
- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
- [17-account-settings-encrypted-tokens.md](./17-account-settings-encrypted-tokens.md)
