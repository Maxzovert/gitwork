# Feature: AI Changelogs & Draft GitHub Releases

> Status: `complete`  
> Added: 2026-09-16  
> Owners / touch points: `src/app/(protected)/releases/page.tsx`, `src/lib/github-releases.ts`, `src/server/api/routers/project.ts`

## What is this?

The **Releases** workspace compares two Git references, generates editable changelog notes with Gemini, and creates a draft GitHub Release without leaving Gitwork.

## Why this?

- Release preparation should not require manually collecting commits and merged pull requests.
- Generated notes remain editable, so maintainers can add context before publishing.
- Creating a draft instead of publishing immediately keeps the final release decision in GitHub.

## How it works

1. `/releases` loads up to 50 repository tags through `project.listGithubTags`.
2. The user selects a base tag and a head tag; the active/default branch is the fallback head.
3. `project.generateChangelog` compares the refs through GitHub, collects up to 80 commits and 40 pull-request references, then asks Gemini to produce release notes.
4. The user edits the title, tag, and generated Markdown.
5. `project.createDraftGithubRelease` creates an unpublished release through the GitHub API and returns its URL.

```
/releases
  → project.generateChangelog
    → github-releases + Gemini
      → editable Markdown
        → project.createDraftGithubRelease
          → GitHub draft Release
```

## Key files

| Path | Role |
|------|------|
| `src/app/(protected)/releases/page.tsx` | Tag selection, changelog editor, and draft-release action |
| `src/lib/github-releases.ts` | Tag listing, ref comparison, PR extraction, and GitHub release creation |
| `src/lib/gemini.ts` | `summariseChangelog` AI generation |
| `src/server/api/routers/project.ts` | Membership checks and release tRPC procedures |
| `src/lib/github-auth.ts` | Resolves Auth0 GitHub connection or encrypted PAT credentials |

## Data model

- No release record is stored locally.
- Generated notes remain in page state until a draft is created or the page is left.
- The selected project supplies the repository URL and active/default branch.

## tRPC / API surface

- `project.listGithubTags` — any project member; reads GitHub tags.
- `project.generateChangelog` — any project member; compares refs and generates notes.
- `project.createDraftGithubRelease` — any project member; requires a user GitHub credential and writes a draft release.
- Every procedure verifies membership in the selected, non-deleted project.

## Env & dependencies

- `GEMINI_API_KEY` — required to generate changelog prose.
- GitHub access through Auth0 GitHub connection with `repo` scope, an encrypted user PAT, or the supported server fallback where applicable.
- `TOKEN_ENCRYPTION_KEY` — required only when the credential comes from a stored user token.
- Octokit performs tag, comparison, and release API calls.

## Developer notes

- The UI requires an existing base tag. Repositories without tags cannot generate a changelog yet.
- Pull requests are inferred from squash/merge commit subjects containing `(#123)`; other merge formats may not appear in the PR list.
- The comparison is capped to control prompt size and latency.
- Gitwork always creates a draft with `generate_release_notes: false`; generated Markdown is the release body.

## Related features

- [02-github-oauth.md](./02-github-oauth.md)
- [06-commits-and-summaries.md](./06-commits-and-summaries.md)
- [10-pr-review-digests.md](./10-pr-review-digests.md)
- [17-account-settings-encrypted-tokens.md](./17-account-settings-encrypted-tokens.md)
