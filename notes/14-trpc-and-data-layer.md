# Feature: tRPC & Data Layer

> Status: `complete`  
> Touch points: root router, trpc setup, Prisma client, API route

## What is this?

The **API backbone**: tRPC on the App Router (`/api/trpc`), Prisma client (`db`), and almost all product mutations/queries on the **`project` router**. Client hooks via `@/trpc/react`.

## Why this?

End-to-end types from server procedures to React Query hooks; one place for auth + membership checks.

## How it works

1. `src/server/api/trpc.ts` — context (auth, db), `publicProcedure` / `protectedProcedure`.
2. `src/server/api/root.ts` — mounts `project` (+ leftover `post` demo).
3. `src/app/api/trpc/[trpc]/route.ts` — HTTP handler.
4. `src/trpc/react.tsx` + `server.ts` + `query-client.ts` — client/RSC helpers.
5. `src/server/db.ts` — Prisma singleton.
6. Exception: Q&A streaming uses a **server action** (`dashboard/action.ts`), then tRPC to save.

## Key files

| Path | Role |
|------|------|
| `src/server/api/root.ts` | AppRouter |
| `src/server/api/trpc.ts` | Procedures + context |
| `src/server/api/routers/project.ts` | Product API |
| `src/server/api/routers/post.ts` | Legacy demo (ignore for product) |
| `src/server/db.ts` | Prisma |
| `src/trpc/react.tsx` | Client provider/hooks |

## Developer notes

- Prefer adding procedures to `project` router (or split routers if it grows too large — update this note).
- Always gate with `protectedProcedure` + `requireProjectMember` / owner as needed.
- `post` router is not a product feature — safe to remove later.

## Related features

- [01-auth-and-user-sync.md](./01-auth-and-user-sync.md)
- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
- [15-env-and-external-services.md](./15-env-and-external-services.md)
