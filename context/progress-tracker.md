# Progress Tracker

## Current Phase
Foundation: getting the repo ready for the software factory. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
`docs/superpowers/plans/2026-12-23-factory.md` (ticket 02). Built on `chore/factory`; the GitHub setup is done and the test ticket is merged (PR 7); left is seeing a fix round push a fix.

## Last Completed Unit
Ticket 03 (issue 9): sign-in in the API is finished. `internal/auth` serves Google sign-in, refresh, logout and test sign-in, with the cookie on `/api/auth`. Production needs `JWT_SIGNING_KEY` and `GOOGLE_CLIENT_ID` set before the first deploy.

## Next Up
1. See a fix round push a fix (the rest of ticket 02).
2. Ticket 04: design tokens, app shell and shared parts.
3. Ticket 06: spaces, invites and joining, which needs the access token check that ticket 03 left for its first protected route.
