# Progress Tracker

## Current Phase
Foundation: getting the repo ready for the software factory. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
`docs/superpowers/plans/2026-12-23-factory.md` (ticket 02). Built on `chore/factory`; the GitHub setup is done and the test ticket is merged (PR 7); left is seeing a fix round push a fix.

## Last Completed Unit
Ticket 05, first half (issue 17): the sign-in page `/signin` (Google Identity Services, and a test sign-in field when `TEST_LOGIN=true`) and the one API client `apps/web/lib/api.ts`, which keeps the access token in memory and shares one refresh on a 401. The web server reads `GOOGLE_CLIENT_ID`, `SITE_URL` and `TEST_LOGIN` per request; `make dev` and `make up-qa` turn test sign-in on. Before it, ticket 04 (issue 12), the shared parts in `apps/web/components`: sheet and confirm dialog, banner, offline banner (in the app shell), switch, setting row, loading placeholders, server problem, button and text field. `/parts` shows them; it is a 404 unless the web server runs with `SHOW_PARTS=true`, which `docker-compose.qa.yml` sets. Before it (issue 11): design tokens, fonts, the message file and the app shell.

## Next Up
1. See a fix round push a fix (the rest of ticket 02).
2. The rest of ticket 05: protecting `/feed`, `/saved` and `/space`, the `/` redirect, and log out.
3. Ticket 06: spaces, invites and joining, which needs the access token check that ticket 03 left for its first protected route.
