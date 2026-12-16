# Feature: Repository Indexing & Embeddings

> Status: `complete`  
> Touch points: github-loader, gemini summarise/embed, IndexingJob, SourceCodeEmbeddings, pgvector

## What is this?

Background **indexing** of a GitHub repo: load source files, AI-summarize each, store **768-dim embeddings** in Postgres (`pgvector`). This is the RAG foundation for Q&A and inputs for project overview.

## Why this?

Raw file dumps are too large for every question. Summaries + vectors let the app retrieve the most relevant files quickly and cite them in answers.

## How it works

1. `startIndexingJob` creates `IndexingJob` (`QUEUED` → `PROCESSING`).
2. `GithubRepoLoader` (LangChain) loads the tree for the target branch with ignore globs.
3. Heuristics pick up to **`MAX_FILES_TO_INDEX` (150)** source files (ts/js/py/go/…); skip lockfiles, assets, configs noise.
4. Per file: Gemini `summariseCode` → `generateEmbeddings` → upsert `SourceCodeEmbeddings` (unique on `projectId + branch + filename`). Vector written via raw SQL for `vector(768)`.
5. Job tracks `processedFiles` / `failedFiles`; project updates `lastIndexedAt` / `lastIndexedCommitSha`.
6. Owners can change the active branch from Q&A; if that branch has no embeddings, `updateActiveBranch` starts an indexing job while preserving the selection.
7. Delay between files (~500ms) to ease rate limits.

```
startIndexing / createProject
  → IndexingJob
    → GithubRepoLoader
      → summarise + embed (Gemini)
        → SourceCodeEmbeddings + pgvector
```

## Key files

| Path | Role |
|------|------|
| `src/lib/github-loader.ts` | Load, select, index, job runner |
| `src/lib/gemini.ts` | `summariseCode`, `generateEmbeddings` |
| `src/lib/github-url.ts` | Parse owner/repo from URL |
| `prisma/schema.prisma` | `SourceCodeEmbeddings`, `IndexingJob` |

## Data model

- `SourceCodeEmbeddings`: `sourcecode`, `summary`, `summaryEmbeddings` (vector), `branch`, `blobSha`, `contentHash`.
- `IndexingJobStatus`: `QUEUED` | `PROCESSING` | `COMPLETED` | `FAILED`.

## Env & dependencies

- `GEMINI_API_KEY`
- GitHub token (see oauth notes)
- `DATABASE_URL` with `pgvector` extension enabled (`postgresqlExtensions` in Prisma)

## Developer notes

- Cap of 150 files is intentional; large monorepos will be incomplete — raise carefully (cost + time).
- Branch-aware uniqueness prevents one branch from overwriting another. A branch switch automatically indexes when context is missing; owners can also re-index manually.
- `backfillNullEmbeddings` exists for rows missing vectors (used from Q&A path).
- Failures on individual files increment `failedFiles` without necessarily failing the whole job — check job error message and counts in UI.

## Related features

- [05-codebase-qa.md](./05-codebase-qa.md)
- [11-project-overview.md](./11-project-overview.md)
- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
