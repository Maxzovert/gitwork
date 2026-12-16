# Feature: Incremental indexing

> Status: `complete`  
> Touch points: GitHub webhook, github-loader, github-diff, BranchIndexState, indexing panel

## What is this?

On push to the project’s active branch, Gitwork re-embeds **only changed files** via GitHub `compareCommits`, instead of reloading the whole repo. Manual **Re-index repo** stays a full index.

## Why this?

Full reloads are slow and expensive (up to 150 files × summary + embedding). Incremental runs cut cost and latency for typical pushes.

## How it works

1. Webhook receives `push` with `before` / `after`.
2. If base SHA is usable and not forced/created → `mode: INCREMENTAL`.
3. `diffBranchSince` classifies added/modified/removed/renamed; large/truncated/zero-base diffs fall back to **full**.
4. Changed blobs are fetched with Octokit `getContent`; content-hash skip avoids re-embedding unchanged files.
5. Removed paths delete embedding rows. New files respect the 150-file cap (no eviction on incremental).
6. If a job is already running, `pendingIndexSha` queues a follow-up incremental run.

## Key files

| Path | Role |
|------|------|
| `src/lib/github-diff.ts` | compareCommits + blob fetch |
| `src/lib/github-loader.ts` | full + incremental jobs, BranchIndexState |
| `src/app/api/webhooks/github/route.ts` | push → incremental/full |
| `src/app/(protected)/dashboard/indexing-panel.tsx` | mode + +/-/− counts |

## Data model

- `IndexingJob.mode`, `baseSha`, `addedFiles`, `modifiedFiles`, `removedFiles`
- `BranchIndexState` per `(projectId, branch)` with `lastIndexedCommitSha`, `pendingIndexSha`

## Env

- Project GitHub token (encrypted) or webhook path owner token
- `GITHUB_CLIENT_*` / user tokens as elsewhere

## Developer notes

- Cap: ~40 changed indexable files per incremental run; otherwise full fallback.
- Credits: `ceil(files/5)` charged to actor (manual) or project owner (webhook).

## Related features

- [22-credits.md](./22-credits.md)
