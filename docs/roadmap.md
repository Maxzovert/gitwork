# Gitwork — Feature Roadmap

Ideas that build on the shipped workspace: **branch-aware codebase Q&A**, **project overviews**, **commit summaries**, **meeting → GitHub issues**, **PR digests**, **release drafting**, and **team collaboration**.

## Shipped

- GitHub Issue export from meeting chapters
- Owner/member team invites and shared project history
- Push webhooks for commit sync and automatic active-branch re-indexing
- **Incremental indexing** on push (compareCommits; full reindex on demand)
- PR review digests with risk callouts
- Branch picker, indexing progress, and branch-scoped embeddings
- Beginner project overview generated from repository docs and indexed code
- AI changelogs between Git refs and draft GitHub Release creation
- Notification preferences and encrypted per-user API-token storage
- **Multi-turn Q&A threads** with branch-locked follow-ups
- **Credits / usage metering** with ledger and Settings history

Repository indexing currently caps selection at **150 files** per full run; incremental runs re-embed changed files only (with a per-run change cap and full fallback).

## Highest leverage (next)

1. **Meeting transcript + audio sync**
   Full transcript, clickable timestamps, and playback tied to chapter cards.

2. **Saved answers → docs/wiki**
   Export Q&As to a project wiki, Notion, or a `docs/` pull request.

3. **Actionable notifications**
   Deliver commit, meeting, and indexing preferences through email or an in-app center.

## Deepen existing features

4. **Release history inside Gitwork**
   Persist generated changelogs and draft-release links.

5. **Smarter index selection**
   Raise/smarter 150-file selection and surface what’s indexed vs skipped.

## Differentiating product ideas

6. **“What broke?” / incident mode**
   Point at a deploy commit or error message; retrieve related files, recent commits, and related meetings.

7. **Architecture map**
   Visual graph of modules from embeddings with click-through to Q&A.

8. **Slack / Discord digest**
   Daily summary of shipped work and unresolved meeting questions.

## Suggested build order

1. Meeting transcript + audio sync
2. Actionable notifications
3. Saved answers → docs
