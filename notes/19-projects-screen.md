# Feature: Projects screen

> Status: `complete`  
> Added: 2026-10-03  
> Owners / touch points: `src/app/projects/*`, app sidebar, top bar, app-boot-gate

## What is this?

A dedicated **Projects hub** (`/projects`) outside the workspace chrome. Users pick a project here; opening one enters that project’s Dashboard (sidebar + top bar).

## Why this?

Listing projects inside the workspace mixed “choose a repo” with project-scoped tools. A separate hub makes open/switch explicit.

## How it works

1. After sign-in, `sync-user` → `/projects` (if memberships) or `/create`.
2. Hub layout: logo + Sign out only (no sidebar).
3. **Open dashboard** sets `gitwork-project-id` and navigates to `/dashboard` for that project.
4. Workspace routes (`/dashboard`, Overview, Q&A, …) require an opened project; otherwise `AppBootGate` sends users back to `/projects`.
5. Sidebar **All projects** + top-bar project name return to the hub to switch.

```
/projects (hub shell)
  → Open dashboard → setProjectId → /dashboard (workspace shell)
  → Add project → /create
```

## Key files

| Path | Role |
|------|------|
| `src/app/projects/layout.tsx` | Hub chrome |
| `src/app/projects/page.tsx` | List + open + add |
| `src/app/(protected)/layout.tsx` | Workspace chrome |
| `src/components/app-boot-gate.tsx` | Require open project for workspace routes |
| `src/hooks/use-projects.ts` | Selection (no auto-pick) |

## Developer notes

- Do not auto-select the first project on load — opening is explicit.
- Keep `/create` outside `(protected)` (full-page onboarding).
- Empty-state copy on feature pages should point at Projects hub.

## Related features

- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
- [13-app-shell-and-navigation.md](./13-app-shell-and-navigation.md)
