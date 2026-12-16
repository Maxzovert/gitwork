# Feature: App Shell & Navigation

> Status: `complete`  
> Touch points: protected layout, sidebar, top bar, boot gate, empty/loading states

## What is this?

The authenticated **app chrome**: sidebar nav, top bar (project switcher + Add), boot/loading gates, page headers, and empty states wrapping Dashboard, Overview, Q&A, Meetings, PR Digests, Releases, Team, and Settings.

## Why this?

Consistent navigation and project context so every feature shares the same workspace selection and loading UX.

## How it works

1. `(protected)/layout.tsx` ensures DB user, wraps sidebar + content.
2. Top bar lists **all projects** in a dropdown (open any project → Dashboard) and an **Add** button → `/create`. Sidebar no longer has an All projects link.
3. `/projects` hub still exists for empty/boot redirects; delete lives in Settings → Danger zone.
4. `app-boot-gate.tsx` handles first-load; if the user has **zero projects**, redirects to `/create`. Workspace routes without an opened project go to `/projects`, but only after `gitwork-project-id` has been read from localStorage.
5. Shared UI: `page-header`, `empty-state`, `status-badge`, shadcn under `components/ui`.

## Key files

| Path | Role |
|------|------|
| `src/app/(protected)/layout.tsx` | Shell |
| `src/app/(protected)/app-sidebar.tsx` | Feature nav (no project list) |
| `src/components/app-top-bar.tsx` | Project switcher, Add, sign out |
| `src/components/app-boot-gate.tsx` | Boot gating |
| `src/components/workspace-loader.tsx` | Loading workspace |
| `src/app/landing-page.tsx` | Public marketing (outside shell) |

## Developer notes

- New top-level feature pages should: add a route under `(protected)`, add a sidebar item, and add a notes file.
- Zero projects go to `/create`, except `/settings` (so users can add a GitHub PAT if OAuth linking fails).
- Don’t nest marketing/landing chrome inside the protected shell.
- Active project comes from localStorage — clear it when debugging “wrong project” bugs.

## Related features

- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
- [19-projects-screen.md](./19-projects-screen.md)
- [01-auth-and-user-sync.md](./01-auth-and-user-sync.md)
- [18-release-drafting.md](./18-release-drafting.md)
