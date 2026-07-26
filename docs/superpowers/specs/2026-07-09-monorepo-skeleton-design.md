# Monorepo Skeleton: Design

Date: 2026-07-09
Status: Approved

## Goal

Decide the repo layout and scaffolding for ThreadLink's three apps (`apps/web`, `apps/mobile`, `apps/api`) so implementation can start. This was discussed in an earlier session and approved in principle, but paused mid-brainstorm on the Go router choice and never written down; this spec finishes and records that discussion.

## Approach considered

**Router**: `architecture.md`'s Stack table left the backend router open as "`net/http` or a thin router such as chi/echo". Two real options were compared: plain `net/http` (Go 1.22+'s built-in method+path routing, zero dependencies, but middleware chaining and route grouping have to be hand-rolled) versus `chi` (a thin, `http.Handler`-compatible router with built-in middleware chaining and route groups). `echo` was ruled out as a fuller framework (binding, validation, etc.) than this small API needs.

**`chi` was chosen**, specifically because Invariant 8 requires "one shared middleware/helper used by every handler" for the pair-membership check, and the CSRF/session design (`docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`) needs the same pattern for its auth and custom-header checks. `chi`'s middleware chaining expresses "wrap every handler in this pair-scoped group with this middleware" directly, where plain `net/http` would need the same wrapping written by hand. `chi` stays a thin layer over `net/http` (its handlers are still `http.HandlerFunc`), so it doesn't hide the standard-library concepts.

**Workspace tooling**: `context/ui-context.md` notes components are "shared where feasible" between the Expo and Next.js apps, which could argue for setting up a JS workspace tool (npm/pnpm workspaces, Turborepo) and a `packages/` directory now. This was rejected: `apps/mobile` is still a placeholder with no real screens (the mobile mockups built so far are static HTML, not React code), so there is nothing to share yet. Setting up workspace tooling before there's real duplicated code to extract is speculative. **Each app is scaffolded as a fully independent project** (`apps/web`, `apps/mobile`, `apps/api`, each with its own dependency manifest); workspace tooling and a `packages/` directory get introduced in whatever future unit first extracts real shared code.

## Directory structure

```
threadlink/
  apps/
    web/       Next.js app (independent, own package.json)
    mobile/    Expo app (independent, own package.json)
    api/       Go module (independent, own go.mod)
  context/     (existing)
  docs/        (existing)
  docker-compose.yml
  .gitignore   (existing, see Local dev / secrets below)
```

No root `package.json` and no root `go.work`, since there is no cross-app dependency yet (see Workspace tooling above). Each app is buildable and runnable on its own from inside its `apps/<name>` directory.

## apps/web

Scaffolded via `create-next-app`: App Router, TypeScript, Tailwind CSS (Tailwind because `ui-context.md`'s design tokens and NativeWind's shared mental model with Tailwind syntax assume it). Package manager: npm, the default that ships with Node, chosen to avoid introducing a second package manager (pnpm/yarn) into the project without a concrete reason to.

## apps/mobile

Scaffolded via `create-expo-app` with the TypeScript template. Stays at the template's default screen, no ThreadLink-specific screens yet; this unit only establishes that the app exists, builds, and runs. Building real mobile screens is separate future work.

## apps/api

A standalone Go module rooted at `apps/api`, using the idiomatic layout:

```
apps/api/
  go.mod
  cmd/
    api/
      main.go       entrypoint: loads config, wires dependencies, starts the chi router
  internal/
    ...              all business-logic packages (handlers, middleware, auth, db access)
```

`internal/` is used (not a flat package or a public `pkg/`) specifically because Go's compiler enforces that `internal/` packages cannot be imported from outside this module, which matches the fact that nothing outside `apps/api` should ever import its packages directly (`architecture.md`'s System boundaries: no client talks to Postgres or business logic except through the API over HTTP). Router: `chi` (see Approach considered above).

## Local dev

`docker-compose.yml` at the repo root runs a local Postgres instance, matching `architecture.md`'s Stack table ("Docker Compose for local development"). This is the only service in the compose file for now; `apps/web`, `apps/mobile`, and `apps/api` are run directly (`npm run dev`, `expo start`, `go run ./cmd/api`), not containerized, since there's no deployment-parity reason to containerize them yet.

## Secrets and environment variables

Per Invariant 11 (secrets via environment variables, never committed), each app that needs secrets gets its own `.env.example` (committed, no real values) alongside a real `.env` (gitignored):

- `apps/api/.env.example`: Postgres connection string, JWT signing key, Google OAuth client ID/secret, Apple OAuth client ID/secret.
- `apps/web/.env.example`: the API's public base URL only. No secrets belong in a client-side `.env` file, since anything prefixed for Next.js client exposure (`NEXT_PUBLIC_*`) ships to the browser.

The repo's existing root `.gitignore` already covers `.env` / `.env.*` (with `!.env.example` excepted), `node_modules/`, `.next/`, `.expo/`, `dist/`, `build/`, so no changes are needed there for the JS apps. A Go build-artifact entry (for example `/apps/api/bin/`) will be added once the actual build/run convention for `apps/api` is decided as part of implementing this skeleton, since that's an implementation detail, not a design decision.

## Non-goals

No real ThreadLink screens or endpoints in this unit, this is scaffolding only: each app exists, has its stated tooling wired up, and runs a "hello world"-level default. No workspace/shared-package tooling (see Approach considered above). No CI/CD pipeline yet.
