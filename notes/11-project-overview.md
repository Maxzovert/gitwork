# Feature: Project Overview Generator

> Status: `complete`  
> Touch points: github-overview, generateProjectOverview, overview page

## What is this?

Generates and saves an **onboarding-style “how this repo works”** brief from README/docs, a folder sketch from embeddings, and recent commit context. Stored on the project with staleness vs last index commit.

## Why this?

New contributors need a map of the codebase. Auto-generated brief beats empty wikis.

## How it works

1. `/overview` → `getOverview` / `generateOverview`.
2. `buildFolderSketch` from embeddings + `fetchRepoDocs` (README etc.).
3. Gemini `generateProjectOverview` with allowed citation files.
4. Persist JSON on `Project.overview` + `overviewGeneratedAt` + `overviewCommitSha`.
5. UI can flag stale when index commit moved.

```
Embeddings folder sketch + README
  → Gemini overview
  → Project.overview JSON
```

## Key files

| Path | Role |
|------|------|
| `src/lib/github-overview.ts` | Sketch + docs + generate orchestration |
| `src/lib/gemini.ts` | `generateProjectOverview` |
| `src/app/(protected)/overview/page.tsx` | UI |
| `src/server/api/routers/project.ts` | `getOverview`, `generateOverview` |

## Data model

- `Project.overview` (Json), `overviewGeneratedAt`, `overviewCommitSha`.

## Developer notes

- Best results after a successful index; README-only still works but thinner.
- Staleness is commit-SHA based — regenerating after big refactors is expected.
- Keep overview JSON schema stable if the UI parses structured sections.

## Related features

- [04-indexing-and-embeddings.md](./04-indexing-and-embeddings.md)
- [06-commits-and-summaries.md](./06-commits-and-summaries.md)
