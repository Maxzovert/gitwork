# Feature: Project Lifecycle & Workspace

> Status: `complete`  
> Touch points: create flow, useProjects, project router, project-access, soft delete

## What is this?

A **project** is a GitHub repo linked into Gitwork: name, URL, active/default branch, indexing state, overview JSON, webhook ids, and membership. Users create projects, switch the active workspace, change branch, soft-delete, and reindex.

## Why this?

Almost every feature is **project-scoped** (Q&A, commits, meetings, digests, team). Create onboarding is **Welcome → Connect GitHub → Repository → Review**. Connect can be **skipped** so users paste a URL; **Create project** still requires GitHub API access (`getGithubStatus.hasToken` via Auth0 GitHub, Settings PAT, or dev `GITHUB_TOKEN`).

## How it works

1. **Create** — `/create` + `createProject` mutation: insert `Project` + `userToProject` (OWNER), then kick off indexing, `pullCommits`, webhook registration in the background. Onboarding is a 4-step wizard (`create-project-onboarding.tsx`) with Skip on Connect and manual URL when repo list fails.
2. **List / switch** — Hub `/projects` lists `getProjects`; **Open dashboard** sets `gitwork-project-id` and enters `/dashboard` for that project only (no auto-select).
3. **Access** — `requireProjectMember` / `requireProjectOwner` in `project-access.ts`.
4. **Branch** — `getBranches`, `updateActiveBranch` (reindex awareness).
5. **Delete** — owners soft-delete from Settings → Danger zone via `DeleteProjectDialog` (`deletedAt`); cleans webhook when possible. Deleting the last project sends the user to `/create`.
6. **Empty workspace** — `AppBootGate` redirects any protected route to `/create` when `getProjects` returns none.
7. **Indexing status** — `getIndexingStatus`, `reindexProject`, `startIndexing`.

```
Create onboarding
  → createProject (OWNER membership)
    → indexing job + pullCommits + webhook
  → dashboard with selected projectId
```

## Key files

| Path | Role |
|------|------|
| `src/app/create/page.tsx` | Create route |
| `src/components/create-project-onboarding.tsx` | Guided wizard |
| `src/components/create-project-dialog.tsx` | In-app create dialog |
| `src/app/(protected)/projects/page.tsx` | List / open / add projects |
| `src/hooks/use-projects.ts` | Client project list + selection |
| `src/components/delete-project-dialog.tsx` | Custom confirm for project delete |
| `src/app/(protected)/settings/page.tsx` | Danger zone delete for active project |
| `src/app/(protected)/app-sidebar.tsx` | App nav (Projects link only) |
| `src/components/app-top-bar.tsx` | Opened project name |
| `src/server/api/project-access.ts` | Membership gates |
| `src/server/api/routers/project.ts` | CRUD / branch / indexing status |

## Data model

- `Project` — githubUrl, branches, indexing timestamps, webhook fields, overview JSON, `deletedAt`.
- `userToProject` — unique `(userId, projectId)`, role `OWNER` | `MEMBER`.

## tRPC surface

`createProject`, `getProjects` (includes caller `role`), `getBranches`, `getMyMembership`, `updateActiveBranch`, `deleteProject`, `getIndexingStatus`, `reindexProject`, `startIndexing`.

## Developer notes

- Always filter `deletedAt: null` when listing projects.
- After create, UI should wait on indexing status rather than assuming embeddings exist.
- Changing `activeBranch` without reindex leaves Q&A/overview stale for that branch — embeddings are branch-keyed.

## Related features

- [19-projects-screen.md](./19-projects-screen.md)
- [02-github-oauth.md](./02-github-oauth.md)
- [04-indexing-and-embeddings.md](./04-indexing-and-embeddings.md)
- [12-team-invites.md](./12-team-invites.md)
