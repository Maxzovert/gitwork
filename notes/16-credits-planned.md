# Feature: Credits / Usage Metering (Planned)

> Status: `planned` — schema only, **not implemented in app code**  
> Touch points: `User.credits` in Prisma, roadmap in `feature.md`

## What is this?

Intended **usage metering** for expensive actions (Q&A, indexing, meeting processing), with a default balance (`User.credits` default **150**). Stripe / free-tier billing is roadmap.

## Why this?

AI + transcription costs scale with usage. Credits would gate abuse and enable monetization later.

## How it works (today)

- **Does not work.** No reads or writes of `credits` under `src/`.
- Field exists so future migrations are easier.

## How it should work (when built)

1. Define cost table per action (ask, index job, meeting process).
2. Atomically decrement `User.credits` (or project-pooled credits) before/after success.
3. Block with a clear error when balance is insufficient.
4. Optional: Stripe top-ups, admin grant, free monthly refill.

## Key files

| Path | Role |
|------|------|
| `prisma/schema.prisma` | `User.credits` |
| `feature.md` | Roadmap item |

## Developer notes

- Do not assume credits are enforced in UI or API.
- When implementing, update this note to `complete` and add deduction call sites + tests.
- Decide: per-user vs per-project pool (team invites complicate per-user metering).

## Related features

- [05-codebase-qa.md](./05-codebase-qa.md)
- [04-indexing-and-embeddings.md](./04-indexing-and-embeddings.md)
- [08-meetings-pipeline.md](./08-meetings-pipeline.md)
