# Progress Tracker

## Current Phase
Foundation: getting the repo ready for the software factory. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
`docs/superpowers/plans/2026-12-23-factory.md` (ticket 02). Built on `chore/factory`; the GitHub setup is done and the test ticket is merged (PR 7); left is seeing a fix round push a fix.

## Last Completed Unit
Ticket 04 (issue 11), first part: design tokens (`packages/design-tokens/tokens.json` to `apps/web/app/tokens.css`, regenerate with `npm run tokens` in `apps/web`), Fraunces and Instrument Sans through `next/font`, the message file `apps/web/messages/en.json` with `t()`, and the app shell with `/feed`, `/saved` and `/space`: tab bar below 900px, rail, list column and detail pane from 900px.

## Next Up
1. Ticket 04, rest: the shared parts (sheet, dialog, banner, switch, setting row, loading, server problem, offline banner).
2. See a fix round push a fix (the rest of ticket 02).
3. Ticket 06: spaces, invites and joining, which needs the access token check that ticket 03 left for its first protected route.
