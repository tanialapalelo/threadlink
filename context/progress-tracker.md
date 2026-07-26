# Progress Tracker

## Current Phase
Monorepo skeleton implemented for web and API: `apps/web` (Next.js) and `apps/api` (Go + chi) are both scaffolded, independently runnable/buildable, no ThreadLink-specific screens or endpoints yet. Local Postgres runs via `docker-compose.yml`. `apps/mobile` (Expo) is deliberately deferred, a collaborator will scaffold it when they start that work (see Task 3 status note in `docs/superpowers/plans/2026-07-18-monorepo-skeleton.md`). The web write CSRF/session design is now unblocked.

## Active Plan
`docs/superpowers/plans/2026-07-18-monorepo-skeleton.md`, effectively complete: Tasks 1, 2, 4, and 5 done; Task 3 (apps/mobile) intentionally deferred, not abandoned.

## Last Completed Unit
Monorepo skeleton scaffold: `apps/web` via `create-next-app` (App Router, TypeScript, Tailwind, ESLint), `apps/api` as a standalone Go module with a `chi` router serving `GET /health` (verified: builds clean, returns `200`), `docker-compose.yml` running Postgres 16 locally. Each app independently buildable; no shared workspace tooling, per the monorepo skeleton design. Documented in `docs/superpowers/plans/2026-07-18-monorepo-skeleton.md`.

## Next Up
1. superpowers:writing-plans for the web write CSRF/session design (`docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`), now unblocked since apps/api and apps/web exist. Must be implemented before any web write endpoint ships (per Invariant 2).
2. First real ThreadLink screens/endpoints (pair creation/invite is the natural starting feature per the core user flow in context/project-overview.md), once auth exists.
3. apps/mobile scaffold, whenever the collaborator who owns it starts that work (Task 3 of the monorepo skeleton plan, steps documented and ready to run as-is).
