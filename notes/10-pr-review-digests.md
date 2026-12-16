# Feature: PR / Review Digests

> Status: `complete`  
> Touch points: github-prs, gemini PR summarizers, pr-digests page

## What is this?

On-demand **digest of open (and recently active) PRs** for the linked repo: AI summary per PR, risk level/areas, reviewer focus, and a “what changed in the last ~7 days” overview. Optional: **post digest comment** on a PR.

## Why this?

Reviewers need a fast picture of review risk without opening every PR. Fits existing GitHub + Gemini stack without scheduling/Slack in v1.

## How it works

1. Page `/pr-digests` → tRPC `getPullRequestDigest`.
2. `buildPullRequestDigest` lists PRs + files via Octokit.
3. Gemini: `summarisePullRequest` per PR + `summarisePullRequestDigestOverview`.
4. No Prisma persistence (live compute).
5. `postPullRequestDigestComment` writes a comment body to GitHub.

```
Octokit PR list + files
  → Gemini per-PR + overview
  → In-app digest UI
  → optional PR comment
```

## Key files

| Path | Role |
|------|------|
| `src/lib/github-prs.ts` | Digest builder + comment post |
| `src/lib/gemini.ts` | PR / overview summarizers |
| `src/app/(protected)/pr-digests/page.tsx` | UI |
| `README-pr-review-digests.md` | Product/spec detail for v1 |

## Data model

- None persisted (by design for v1).

## Developer notes

- Expensive on large repos (many open PRs) — consider caching later.
- Out of v1: scheduled digests, Slack/email, codeowners enforcement (see README-pr-review-digests.md).
- Membership-gated via project access helpers.

## Related features

- [02-github-oauth.md](./02-github-oauth.md)
- [06-commits-and-summaries.md](./06-commits-and-summaries.md)
