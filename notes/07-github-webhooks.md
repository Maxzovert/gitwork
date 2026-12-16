# Feature: GitHub Push Webhooks

> Status: `complete`  
> Touch points: github-webhook, `/api/webhooks/github`, ingestPushCommits

## What is this?

Per-project **GitHub push webhooks** so new commits are ingested and AI-summarized automatically — without waiting for a manual refresh or dashboard load.

## Why this?

Polling “last N commits on load” goes stale. Webhooks keep the commit timeline live for active repos.

## How it works

1. `registerProjectWebhook` creates a GitHub webhook pointing at `{APP_URL}/api/webhooks/github`, stores `webhookSecret` + `githubWebhookId` on `Project`.
2. Triggered on project create, `getCommits`, or `setupCommitWebhook`.
3. Route handler: verify HMAC signature → handle `ping` → on `push`, call `ingestPushCommits`.
4. Soft-delete project attempts webhook cleanup.

```
GitHub push event
  → POST /api/webhooks/github (HMAC verify)
    → ingestPushCommits
      → Commit rows + AI summaries
```

## Key files

| Path | Role |
|------|------|
| `src/lib/github-webhook.ts` | Register / ensure / delete webhook |
| `src/app/api/webhooks/github/route.ts` | Public webhook endpoint |
| `src/lib/github.ts` | `ingestPushCommits` |
| `src/middleware.ts` | Must allow `/api/webhooks` without Auth0 session |

## Env & dependencies

- **`APP_URL`** — must be a publicly reachable HTTPS URL (use ngrok/Cloudflare tunnel locally).
- GitHub token with permission to manage repo hooks (`repo` scope).

## Developer notes

- Localhost without a tunnel will never receive events — register fails or silently never fires.
- Signature verification failures = wrong secret or body parsing (must use raw body for HMAC).
- Middleware: keep webhooks on the public allowlist or deliveries 401.

## Related features

- [06-commits-and-summaries.md](./06-commits-and-summaries.md)
- [15-env-and-external-services.md](./15-env-and-external-services.md)
