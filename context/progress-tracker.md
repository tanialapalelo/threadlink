# Progress Tracker

## Current Phase
The app is complete enough to try on one computer. The build order is in section 10 of `docs/superpowers/specs/2026-12-22-launch-design.md`.

## Active Plan
None. What is left before testers needs a person: see Next Up.

## Last Completed Unit
The web screens for everything the API does (tickets 10 and 12 to 18, with the web part of 20 and 21).

- `lib/space-context.tsx` keeps the space up to date. It asks every 30 seconds while the page is visible, with an ETag, and raises `version`; `lib/use-links.ts` then reads the lists again.
- What a list shows is in the address (`/feed?view=…&q=…`). `ListDetail` puts the list and the open link side by side from 900px, and the link over the list below that.
- A link that could not be sent waits in localStorage per person and space (`lib/unsent.ts`), and keeps its ID so it never arrives twice.
- `public/sw.js` only shows notifications. It caches nothing.
- `proxy.ts` gives every page a content security policy with a new nonce, so no page is static.

Before it, in the API: safe fetching and previews (`internal/safehttp`, `previews`, `jobs`), links, notes, tags, search and saved (`links`), leaving and deleting (`spaces`, `auth`), notifications (`notifications`), alerts, stats, limits, headers and closed sign-in.

## Next Up
1. Ticket 11: the first deploy, closed with `ALLOWED_EMAILS`, and a tested restore.
2. Trying it on a real Android phone and iPhone: install, share, notifications.
3. The iPhone Shortcut. Until `SHORTCUT_URL` is set, the help page explains copying.
4. Ticket 19: landing page, privacy page and terms, in their own repo. `SITE_URL` links to them.
