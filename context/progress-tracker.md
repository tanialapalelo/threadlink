# Progress Tracker

## Current Phase
Foundation: getting the repo ready for the software factory. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
`docs/superpowers/plans/2026-12-23-factory.md` (ticket 02). Built on `chore/factory`; the GitHub setup is done and the test ticket is merged (PR 7). A fix round that pushes a fix was seen on PR 20.

## Last Completed Unit
Ticket 06 (issue 21), built by hand in a session: `apps/api/internal/spaces` with `GET /me`, spaces, invite codes and joining. Every `/spaces/{spaceID}` route sits behind one membership check (outsiders get 404, writes to a closed space get 409), and a test walks the router to prove it. Invite lookups are limited to 10 a minute per address. Production behind nginx needs `TRUST_PROXY=true`. Ticket 09 must stop the silent replacement of a lone space once it has links (a test fails when the `links` table appears). No web screens yet. Before it, ticket 05, second half (issue 18): `/feed`, `/saved` and `/space` sit behind `SessionGate` in the shell layout. It refreshes the session on load (loading placeholders meanwhile), sends a person without a session to `/signin?next=…`, shows the server problem screen when the API fails without signing anyone out, and sends a session that ends while the app is open to `/signin` with "You were signed out. Sign in to continue". Sign-in returns only to a page of this app (`lib/return-to.ts`), otherwise to `/feed`. `/` shows nothing and goes to `/feed` or `/signin`. `/space` has Log out. Before it, ticket 05, first half (issue 17): the sign-in page `/signin` (Google Identity Services, and a test sign-in field when `TEST_LOGIN=true`) and the one API client `apps/web/lib/api.ts`, which keeps the access token in memory and shares one refresh on a 401. The web server reads `GOOGLE_CLIENT_ID`, `SITE_URL` and `TEST_LOGIN` per request; `make dev` and `make up-qa` turn test sign-in on. Before it, ticket 04 (issue 12), the shared parts in `apps/web/components`: sheet and confirm dialog, banner, offline banner (in the app shell), switch, setting row, loading placeholders, server problem, button and text field. `/parts` shows them; it is a 404 unless the web server runs with `SHOW_PARTS=true`, which `docker-compose.qa.yml` sets. Before it (issue 11): design tokens, fonts, the message file and the app shell.

## Next Up
1. Ticket 07: first-run, join and Pair screens.
