# Progress Tracker

## Current Phase
UI design system fully documented for both mobile and web. Web's scope changed from read-only to full write parity with mobile (decided 2026-07-08); the security design for that expanded write surface (decided 2026-07-09) and the monorepo skeleton design (decided 2026-07-09, including the chi router choice) are both written up and approved, but neither has an implementation plan or any actual code yet. No app code exists in the repo at all yet, only `context/` docs and `docs/superpowers/specs/`.

## Active Plan
None yet. Two approved designs are waiting on superpowers:writing-plans:
1. Monorepo skeleton (`docs/superpowers/specs/2026-07-09-monorepo-skeleton-design.md`): apps/web (Next.js), apps/mobile (Expo placeholder), apps/api (Go + chi), each independently scaffolded, no workspace tooling yet. This is a prerequisite for the item below, since there is nowhere yet to attach CSRF/session middleware code.
2. Web write CSRF/session design (`docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`): approved but blocked on (1) existing first, since it modifies `apps/api` auth handlers and `apps/web` client code that don't exist yet.

## Last Completed Unit
Monorepo skeleton design decided: `chi` chosen as the Go router (over plain `net/http` and `echo`) because Invariant 8's shared pair-membership middleware and the CSRF/session design's auth middleware both need `chi`'s middleware-chaining ergonomics. Workspace tooling (npm/pnpm workspaces, Turborepo, a `packages/` dir) deliberately deferred until `apps/mobile` has real code to share, per YAGNI; each app is scaffolded fully independently for now. Documented in `docs/superpowers/specs/2026-07-09-monorepo-skeleton-design.md`; `context/architecture.md` (Stack table) and `context/code-standards.md` (stale "Supabase" reference) updated to match.

## Next Up
1. superpowers:writing-plans for the monorepo skeleton (scaffold apps/web, apps/mobile, apps/api, docker-compose.yml, .env.example files), then implement it.
2. Once the skeleton exists, superpowers:writing-plans for the web write CSRF/session design, then implement it, before any web write endpoint ships (per Invariant 2).
