# Progress Tracker

## Current Phase
As of 2026-12-05 the delivery goal changed to shipping web + API fast with AI doing the implementation, deployed to a Hostinger VPS at `threadlink.madebytl.com` (see `architecture.md` Deployment and Delivery workflow). Immediate step: a design session (mobile-first, shared tokens for web and mobile) before continuing code. Core auth implementation is paused on branch `feat/core-auth`, working through `docs/superpowers/plans/2026-08-01-core-auth.md` task-by-task; Tasks 1-8 done and committed: migrations, Postgres connection, `users` and `refresh_tokens` repositories, JWT access tokens, refresh token generation/hashing, Google ID token verifier, and the `POST /auth/google` handler (full sign-in flow working end to end in tests). A parallel learning-notes trail lives in her Obsidian vault (`LearningLoop/Notes/Technical/Personal Project/ThreadLink/`), `Logs/` folder has a session-by-session narrative of every task including full explanations, `Tech Stack/` has reusable Go-language and concept reference notes. That vault is the detailed "how/why" record; this file and git history are the authoritative "what/how far."

## Active Plan
`docs/superpowers/plans/2026-08-01-core-auth.md`. Setup + Tasks 1-8 checked off and committed. Task 9 (`POST /auth/refresh` handler + CSRF middleware) in progress, not yet committed.

## Last Completed Unit
Task 8: `POST /auth/google` handler (`apps/api/internal/handler/`), ties together every earlier task, commit `693b509`. Verified via `go test ./internal/handler/...` (fake `GoogleVerifier`, real Postgres via rolled-back transactions), both tests pass.

## Next Up
0. Design session (superpowers:brainstorming): revisit `context/ui-context.md` (existing terracotta/sage/Inter tokens, 2026-07-08) for mobile-first web + mobile, define `packages/design-tokens`, sketch the 3-4 core screens at mobile and desktop widths. Then resume the list below, now executed with subagents instead of coach mode.
1. Finish Task 9 (`RequireWebClientHeader` middleware + `POST /auth/refresh` handler) of the core auth plan, currently in progress.
2. Task 10 (`POST /auth/logout`), Task 11 (wire everything into `main.go`, CORS, `.env` additions), Task 12 (update `context/code-standards.md` and this file again once the whole unit is done).
3. After core auth ships: the web write CSRF/session design's client side (`apps/web` needs an actual Google sign-in button and a fetch client that holds the access token in memory and calls `/auth/refresh` on 401), then pair creation/invite as the first real ThreadLink feature.
