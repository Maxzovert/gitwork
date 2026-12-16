# Redis (Upstash) in Gitwork

Redis holds **ephemeral coordination data**. Postgres remains the source of truth for users, billing, tokens, and projects.

## Env

```env
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

Optional locally: without these, the app uses in-memory rate limits and signed-cookie OAuth state.

## Key layout

| Key | TTL | Purpose |
|-----|-----|---------|
| `rl:*` / `rl:admin:*` | window | Rate-limit counters (`@upstash/ratelimit`) |
| `lock:fulfill:{externalId}` | 30s | Serialize Stripe fulfill / confirm |
| `oauth:{state}` | 10m | GitHub OAuth state (one-time GET+DEL) |
| `sessionVersion:{userId}` | 30d | Fast revoke check for `gitwork_session` JWTs |
| `ban:{userId}` | 1h | Short ban hint cache (Postgres still authoritative) |
| `pwdreset:{token}` | 1h | Demo account password-reset token payload |
| `pwdreset:user:{userId}` | 1h | Latest reset token id (invalidate previous) |

## What stays in Postgres

- Users, plans, credits, `PaymentOrder`, transactions
- Encrypted GitHub tokens
- Projects, memberships, invites, embeddings, analyses
- Auth0 / GitHub identity links

## Failure behavior

- Rate limit: falls back to in-memory on Redis errors
- Fulfill lock: if lock busy or Redis down, DB `PaymentOrder` claim still prevents double grants
- OAuth: Redis preferred; signed cookie JWT fallback when Redis unset
- Session version: Redis cache first; Postgres on miss
