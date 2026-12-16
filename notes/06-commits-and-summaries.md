# Feature: Commits & AI Summaries

> Status: `complete`  
> Touch points: github.ts, gemini commit summaries, commit-log UI, syncCommits / getCommits / summarizeCommit

## What is this?

Gitwork pulls recent commits for a project and shows a normal commit timeline on the dashboard. Users can click **Summarize** on a commit to generate (or reveal) a plain-language AI summary of the diff.

## Why this?

Raw commit messages are enough for most scanning. Diff-aware summaries are useful on demand and should not run automatically for every commit (API cost + noise).

## How it works

1. `pullCommits` / `ingestCommits` fetch commit metadata via Octokit and store rows with the commit subject as a placeholder `summary`.
2. Dashboard `commit-log.tsx` shows author, time, hash, and message by default.
3. **Summarize** calls `project.summarizeCommit` → `summarizeProjectCommit` → Gemini `aiSummariesCommits` → persists `Commit.summary`, then expands the summary panel.
4. If an AI summary already exists, the button toggles Show / Hide without re-calling Gemini.
5. Manual refresh: `syncCommits`. Live path: push webhooks call `ingestPushCommits`.

```
GitHub commits API
  → Commit table (message only)
  → User clicks Summarize
    → diff → Gemini → summary panel
```

## Key files

| Path | Role |
|------|------|
| `src/lib/github.ts` | Fetch / ingest / on-demand `summarizeProjectCommit` |
| `src/lib/gemini.ts` | Commit summarization prompt |
| `src/app/(protected)/dashboard/commit-log.tsx` | Timeline UI + Summarize button |
| `src/server/api/routers/project.ts` | `getCommits`, `syncCommits`, `summarizeCommit` |

## Data model

- `Commit`: message, hash, author, avatar, date, AI `summary` (placeholder until summarized).

## Developer notes

- Do not auto-enhance summaries on ingest.
- Re-summarize only when placeholder / failed summary; cached AI summaries are reused.
- Large diffs may be truncated before Gemini — check `github.ts` when debugging weak summaries.

## Related features

- [07-github-webhooks.md](./07-github-webhooks.md)
- [02-github-oauth.md](./02-github-oauth.md)
- [11-project-overview.md](./11-project-overview.md)
