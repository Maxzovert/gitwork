# ADR 001 — Prefer GitHub App authentication

## Status

Accepted (design). Implementation deferred to a dedicated product milestone.

## Context

Gitwork currently authenticates to GitHub with:

1. Direct GitHub OAuth App user tokens
2. User-supplied classic / fine-grained PATs (AES-256-GCM encrypted at rest)
3. A local-only `GITHUB_TOKEN` fallback (disabled in production)

PATs and user OAuth tokens are long-lived, hard to scope per repository, and create nondeterministic “which owner’s token?” behavior for shared projects.

## Decision

Prefer a **GitHub App** for SaaS repository access:

- Installation-scoped, repository-selective permissions
- Short-lived installation access tokens
- Clear revocation when an installation is removed
- Explicit project ↔ installation binding (no global PAT confused deputy)

Until the App ships, Gitwork will:

- Require a per-user encrypted credential (OAuth or PAT)
- Validate identity via GitHub `/user` before persistence
- Bind ciphertext with AAD to `userId` + provider
- Use the earliest project OWNER’s token deterministically
- Never use a production server PAT for tenant repos

## Consequences

- Product work: App registration, install callback, installation store, token minting
- Migration: map existing projects to installations; keep PAT path as fallback during transition
