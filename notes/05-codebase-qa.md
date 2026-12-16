# Feature: Codebase Q&A (RAG)

> Status: `complete`  
> Touch points: ask-question UI, dashboard server action, qa page, saveAnswer

## What is this?

Ask natural-language questions about the **indexed** repo. Answers **stream** from Gemini with **cited file snippets**. Users can save Q&A history and browse it on `/qa`.

## Why this?

Developers (and new teammates) need fast “where / how does X work?” without manually grepping. Embeddings make retrieval repo-aware; streaming keeps UX responsive.

## How it works

1. UI: Dashboard / Q&A `ask-question.tsx` — pick **repo** (project) + **branch**, then ask. Calls server action `askQuestion` in `dashboard/action.ts` (not tRPC).
2. Embed the question (`generateEmbeddings`).
3. Optionally backfill null embeddings.
4. **Hybrid retrieval**: keyword-ish filtering + cosine distance (`<=>`) over `SourceCodeEmbeddings` for the selected branch (falls back to active/default).
5. Build a prompt with top file contexts → `streamText` (Vercel AI SDK + Google Generative AI) → `createStreamableValue` to the client.
6. **Auto-save** via tRPC `saveAnswer` when the stream finishes; list via `getQuestions` on `/qa` and a recent strip on the dashboard. Owners changing branch also call `updateActiveBranch` (may trigger re-index if that branch has no embeddings).

```
askQuestion (server action, optional branch)
  → embed query
  → pgvector + keyword retrieval (branch-scoped)
  → stream Gemini answer + file refs
  → saveAnswer → Question row → Q&A list
```

## Key files

| Path | Role |
|------|------|
| `src/app/(protected)/dashboard/action.ts` | RAG + streaming |
| `src/app/(protected)/dashboard/ask-question.tsx` | Ask UI (question → repo/branch) |
| `src/app/(protected)/dashboard/indexing-panel.tsx` | Separate indexing status / re-index |
| `src/app/(protected)/qa/page.tsx` | Saved history |
| `src/components/file-references.tsx` | Cite files in UI |
| `src/server/api/routers/project.ts` | `saveAnswer`, `getQuestions` |

## Data model

- `Question`: `question`, `answer`, `fileReference` (JSON), `projectId`, `userId`.

## Env & dependencies

- `GEMINI_API_KEY`
- Indexed project (see indexing notes)

## Developer notes

- Asking before indexing completes returns poor/empty context — gate UI on indexing status.
- Retrieval is **branch-scoped** to the branch passed into `askQuestion` (or active/default).
- Completed answers auto-save to Q&A; manual Save remains as a fallback if auto-save did not run.
- Multi-turn chat is **not** implemented yet (roadmap in `feature.md`).
- Credits field is not deducted (see credits note).

## Related features

- [04-indexing-and-embeddings.md](./04-indexing-and-embeddings.md)
- [11-project-overview.md](./11-project-overview.md)
