# Progress Tracker

## Current Phase
UI design system fully documented for both mobile and web (colors, type, radius, layout patterns, shared components). Web's scope changed from read-only to full write parity with mobile (decided 2026-07-08); the security design for that expanded write surface (CSRF protection, browser session/token handling) was decided 2026-07-09 and `architecture.md` is updated to reflect it, but it has not been implemented yet.

## Active Plan
None yet. Two things are open and unfinished:
1. Unit "monorepo skeleton" (apps/web, apps/mobile placeholder, apps/api in Go): design was discussed in chat and approved in principle, but the design doc was never written to docs/superpowers/specs/. Paused mid-brainstorm on the Go router choice (net/http vs chi) to prioritize UI/Figma work; not started as an actual implementation plan.
2. Web write CSRF/session design (`docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`) is approved but has no implementation plan yet; needs superpowers:writing-plans before any code is written.

## Last Completed Unit
Two units landed back to back: (1) web layout patterns (sidebar nav, centered modal, single-column content column, shared tag-filter chip pattern) added to `context/ui-context.md`, which previously only documented mobile layout patterns; all mockups (mobile + web) are confirmed live in the Figma file via manual html.to.design import, since the Figma MCP connection had hit its Starter-plan rate limit. (2) The web write-security design: refresh token moves to an `httpOnly`, `SameSite=Strict` cookie scoped to `/auth/refresh` (so sessions persist across page reload), CSRF defended via a required custom header that forces CORS-preflight enforcement (Invariant 12) rather than a stateful CSRF token, since only `/auth/refresh` and `/auth/logout` touch the cookie and every other write endpoint already authenticates via `Authorization: Bearer`. Documented in `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`; `context/architecture.md` (Status note, Invariant 2, Auth and access model, System boundaries) updated to match.

## Next Up
1. Turn the web write-security design into an implementation plan (superpowers:writing-plans), then implement it, before any web write endpoint ships (per Invariant 2).
2. Resume the Go monorepo skeleton design doc (see Active Plan above), including the still-open net/http vs chi router decision. The user is learning Go in parallel, so actual Go implementation is intentionally deferred, docs/specs for it can proceed earlier if useful.
