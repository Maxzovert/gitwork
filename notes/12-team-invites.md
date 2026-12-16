# Feature: Team Invites & Roles

> Status: `complete`  
> Touch points: team page, invite token route, ProjectInvite, membership mutations

## What is this?

Owners invite teammates via **token links**, accept invites, list members, change **OWNER / MEMBER** roles, remove members, or leave — with a rule that a project always keeps **≥1 owner**.

## Why this?

Q&A, meetings, and commits are more valuable as a shared workspace than solo tooling. `userToProject` already existed; invites make joining practical.

## How it works

1. Owner opens `/team` → `getOrCreateInvite` / `regenerateInvite` / `revokeInvite`.
2. Share `/invite/[token]`.
3. Signed-in user `acceptInvite` → `userToProject` row.
4. `updateMemberRole`, `removeMember`, `leaveProject` enforce owner invariants via `project-access` helpers.
5. All project-scoped features use `requireProjectMember` (or owner for destructive ops).

```
Owner creates invite token
  → /invite/[token]
    → acceptInvite → membership
      → shared project features
```

## Key files

| Path | Role |
|------|------|
| `src/app/(protected)/team/page.tsx` | Members / invites UI |
| `src/app/invite/[token]/page.tsx` | Accept flow |
| `src/server/api/project-access.ts` | Role checks |
| `src/server/api/routers/project.ts` | Invite + member procedures |

## Data model

- `ProjectInvite`: `token`, `role`, `expiresAt`, `revokedAt`, `createdByUserId`.
- `ProjectRole`: `OWNER` | `MEMBER`.

## tRPC surface

`getMembers`, `getActiveInvite`, `getOrCreateInvite`, `regenerateInvite`, `revokeInvite`, `getInvitePreview`, `acceptInvite`, `updateMemberRole`, `removeMember`, `leaveProject`, `getMyMembership`.

## Developer notes

- Invite route must stay reachable for authenticated users who aren’t members yet — check layouts/middleware.
- Regenerating tokens invalidates old links (by design).
- GitHub API calls for a project often use an **owner’s** OAuth token — members don’t need their own GitHub connect for every read, but issue creation still needs a capable token.

## Related features

- [01-auth-and-user-sync.md](./01-auth-and-user-sync.md)
- [03-projects-lifecycle.md](./03-projects-lifecycle.md)
- [02-github-oauth.md](./02-github-oauth.md)
