# Feature: Meeting Chapters → GitHub Issues

> Status: `complete`  
> Touch points: github-issues.ts, issues-list UI, createGithubIssueFromMeetingIssue

## What is this?

One-click **create a real GitHub Issue** from a meeting chapter (`Issue` row). Stores `githubIssueNumber` / `githubIssueUrl` and is **idempotent** if already created.

## Why this?

Chapters already look like tickets. Exporting them closes the loop from meeting → shipping work on GitHub.

## How it works

1. User opens meeting detail → `issues-list.tsx`.
2. Clicks create → tRPC `createGithubIssueFromMeetingIssue`.
3. `createGithubIssueFromChapter` / helper in `github-issues.ts` uses Octokit issues API on the project repo.
4. Body includes chapter summary, timestamps, and a link back to the Gitwork meeting.
5. Updates the local `Issue` with number + URL; if already set, returns existing without duplicating.

```
Meeting Issue (chapter)
  → Octokit issues.create
  → githubIssueNumber / githubIssueUrl on Issue
```

## Key files

| Path | Role |
|------|------|
| `src/lib/github-issues.ts` | GitHub Issues API + body formatting |
| `src/app/(protected)/meetings/[meetingId]/issues-list.tsx` | UI actions |
| `src/server/api/routers/project.ts` | `createGithubIssueFromMeetingIssue` |

## Data model

- `Issue.githubIssueNumber`, `Issue.githubIssueUrl` (nullable until export).

## Env & dependencies

- GitHub OAuth with permission to create issues on the repo (`repo` scope).

## Developer notes

- Requires project membership + resolvable GitHub token (owner’s token).
- Idempotency depends on checking stored number/URL — don’t clear those fields casually.
- Title/body templates live in `github-issues.ts` — adjust there for org conventions / labels.

## Related features

- [08-meetings-pipeline.md](./08-meetings-pipeline.md)
- [02-github-oauth.md](./02-github-oauth.md)
