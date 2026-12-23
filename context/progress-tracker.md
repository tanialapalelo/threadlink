# Progress Tracker

## Current Phase
Foundation: getting the repo ready for the software factory. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
`docs/superpowers/plans/2026-12-22-repo-foundation.md` (ticket 01). Built on `chore/repo-foundation`, waiting for review and merge.

## Last Completed Unit
Google sign-in on the API: migrations, users, refresh tokens, access tokens and the `POST /auth/google` handler. The handler is tested but not reachable yet; ticket 03 adds refresh and logout and connects all three to the server.

## Next Up
1. Ticket 00: designs for the screens that do not have one yet.
2. Ticket 02: the software factory.
3. Ticket 03: finish and correct sign-in.
