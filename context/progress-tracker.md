# Progress Tracker

## Current Phase
The app is complete enough to try on one computer. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
None. What is left before testers needs a person: see Next Up.

## Last Completed Unit
Group spaces and the new design (`docs/superpowers/specs/2026-12-27-group-spaces-and-saas-design.md`), in the API and the web app.

- A space holds up to 20 people and a person can be in 20 spaces. Every link has notes from everybody (`links`, `spaces`, migration `000009_group_spaces`).
- `components/shell/account-gate.tsx` loads the person and their spaces, `spaces/[spaceId]/space-gate.tsx` the open space. `lib/live.ts` asks for news every 30 seconds while the page is visible; `lib/use-links.ts` then reads the lists again.
- What a list shows is in the address (`/spaces/<id>?type=…&q=…`). An open link is beside the list from 900px and in its place below that.
- A link that could not be sent waits in localStorage per person and space (`lib/unsent.ts`), and keeps its ID so it never arrives twice.
- `public/sw.js` only shows notifications. It caches nothing.
- `proxy.ts` gives every page a content security policy with a new nonce, so no page is static.

Before it, in the API: safe fetching and previews (`internal/safehttp`, `previews`, `jobs`), links, notes, tags, search and saved (`links`), leaving and deleting (`spaces`, `auth`), notifications (`notifications`), alerts, stats, limits, headers and closed sign-in.

## Next Up
1. Ticket 11: the first deploy, closed with `ALLOWED_EMAILS`, and a tested restore.
2. Trying it on a real Android phone and iPhone: install, share, notifications.
3. The iPhone Shortcut. Until `SHORTCUT_URL` is set, the help page explains copying.
4. Ticket 19: landing page, privacy page and terms, in their own repo. `SITE_URL` links to them.
