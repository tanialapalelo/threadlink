# ThreadLink launch design (web + API, built with a software factory)

Date: 2026-12-22
Status: Approved by the maintainer on 2026-12-22. Changed on 2026-12-23: the landing page moved to its own repository, and the missing screens are designed (section 15 lists the changes)
Changed on 2026-12-27 by: [group spaces and the new design](2026-12-27-group-spaces-and-saas-design.md) (spaces hold up to 20 people, one person has several, new routes, new look). Where they differ, that document wins.

This spec takes ThreadLink from "sign-in is two-thirds built" to a public beta. It builds on the existing code; it is not a rewrite. Where it disagrees with an older document, this one wins, and ticket 01 updates the older document.

Still valid and not repeated here: `2026-12-05-ui-design-v2-design.md` and `2026-12-23-screens-design.md` (how every screen looks and reads), `2026-08-01-core-auth-design.md` and `2026-07-09-web-write-auth-csrf-session-design.md` (sign-in, except section 4 below), and the invariants in `context/architecture.md` (except the changes in section 12).

## 1. Intent and goals

Two people who send each other links lose them in chat. ThreadLink is their shared inbox: a link, why it was sent, and what the other person thought of it.

Goals:
- A public beta that real pairs can use on the web, on phone and desktop.
- Production quality from the start: private data stays private, deploys are repeatable, backups are tested, and the API can later run as several copies.
- Code that a person can take over ticket by ticket at any time. Agents write most of it first; nothing may depend on agents to be understood.

Non-goals for this spec: a native app (Expo), Apple sign-in, more than one space per person in the interface, billing and plan limits, email, AI features, dark mode, Indonesian text, chat threads, in-app playback.

Anti-goals (a failure even if it works):
- One pair can see anything belonging to another pair.
- Sharing a link on Android takes more steps than sending it in a chat app.
- A PR too large to review in one sitting, or code only an agent could follow.

## 2. Approaches considered

- **A. Finish the current stack: Next.js + Go API.** Keeps all existing code and decisions. Two apps to run and test, and token sign-in to finish.
- **B. One Go program serving a Vite web app.** Fewer moving parts, but replaces Next.js and the sign-in design.
- **C. Hosted backend.** Fastest start, but discards the Go API and the reasons for choosing it.

**Picked: A**, by the maintainer. Next.js suits public pages and invite links, and the Go API can be scaled separately.

## 3. Shape of the system

```
browser ── https ── reverse proxy ──┬── /api/*  (prefix stripped) ── Go API ── Postgres
                                    └── everything else ─────────── Next.js
```

- One public address for web and API, so no cross-origin calls from the web app.
- Locally and in QA there is no reverse proxy: a Next.js rewrite sends `/api/*` to the API with the prefix stripped. The rewrite target is fixed when Next.js is built, so it is a build argument (`API_INTERNAL_URL`).
- The access token lives only in browser memory, so signed-in screens load their data in the browser. Next.js renders only public pages on the server: sign-in, help, and the join page.
- The landing, privacy and terms pages are a separate website in its own repository, on its own address. It shares no code, cookies or deploys with the app. The app only links to it, through `SITE_URL`.
- The Go API keeps no session state in memory. Background work lives in a Postgres `jobs` table claimed with `FOR UPDATE SKIP LOCKED`, so a second copy of the API needs no redesign. The one exception is rate limiting, which is counted per copy in version 1.
- The reverse proxy is the nginx that already runs directly on the server, behind Cloudflare. Caddy is dropped from the plan. Both app containers publish their ports on the server's loopback address only, which nginx can reach. The server is shared, so only the maintainer changes nginx, and other sites must be unaffected. nginx passes the real client IP, and the API trusts that header only when `TRUST_PROXY=true`.

### Web routes

| Route | Who | What |
|---|---|---|
| `/` | public | Shows nothing itself: goes to `/feed` when signed in, otherwise to `/signin` |
| `/signin`, `/welcome` | first run | Google sign-in; name the space; invite |
| `/join/[code]` | public | Accept an invite |
| `/feed`, `/feed/[linkId]`, `/saved`, `/space` | signed in | Main screens; `/space` is the tab labelled "Pair" |
| `/space/notifications`, `/space/leave`, `/space/delete-account` | signed in | Pages opened from the Pair screen |
| `/share` | signed in | Receives a shared link and shows the add-link form |
| `/help/sharing` | public | How to share from an iPhone or Android phone |

## 4. Sign-in: finish and correct

The remaining tasks of the core auth plan (refresh, logout, wiring, docs) are done with these corrections:

1. **Cookie path is `/api/auth`**, not `/auth/refresh` or `/api/auth/refresh`. The first never matches in the browser, so a reload signs people out. The second never reaches logout, so logout would leave the session valid on the server. The cookie stays host-only, and `CookieDomain` is removed.
2. Tests for refresh and logout run through a real HTTP client with a cookie jar and the `/api` prefix, so a wrong path fails the test. A test proves that a token captured before logout no longer refreshes afterwards.
3. `/auth/google` also requires the `X-ThreadLink-Client: web` header.
4. A successful refresh extends the session to 30 days from now and resends the cookie. An active person is never signed out; an unused session ends after 30 days. The token value does not change, which keeps several open tabs working.
5. Access tokens are accepted only with the HS256 method, and the server refuses to start with a missing or short (under 32 bytes) signing key.
6. The web app gets the Google ID token from Google Identity Services and posts it to the API. There is no OAuth redirect and no client secret; the unused secret and Apple variables are removed from `.env.example`.
7. CORS is not enabled: nothing calls the API from another origin yet.

**Test sign-in.** QA cannot use Google. `POST /auth/test-login` signs in a named test person. The route exists only when `TEST_LOGIN=true`, and the server refuses to start if that is combined with `APP_ENV=production`. A test covers the refusal.

## 5. Data

"Space" is the word in code and API; it always has at most two members. Migrations stay as numbered SQL files and are applied by the API at startup, under a database lock.

| Table | Holds | Rules the database enforces |
|---|---|---|
| `spaces` | optional name, creator, `closed_at`, `changed_at` | |
| `space_members` | space, person, slot 1 or 2, joined, left | one person per slot, so a third member is impossible |
| `invites` | space, code, expiry, used | code unique |
| `links` | space, sender, URL, title, thumbnail, domain, type, preview state | ID is a UUID made by the client, so a retry never adds a link twice |
| `notes` | link, author, text (max 1,000 characters) | one note per person per link |
| `link_views` | link, person, seen time | one per person per link |
| `saves` | link, person | one per person per link |
| `tags`, `link_tags` | tag names per space (max 30 characters) | name unique per space, ignoring case |
| `link_previews` | fetched preview per URL, kept 24 hours | |
| `push_subscriptions`, `notification_settings` | devices; links on/off, notes on/off, quiet hours, timezone | |
| `jobs` | preview fetches and notifications to send | |

- **Several spaces later:** nothing in the schema limits a person to one space. The one-space rule is a check in the service, made inside a transaction that locks the person's row. Removing it later needs no data migration.
- Every write inside a space updates `spaces.changed_at` in the same transaction.
- Lists use keyset pagination (30 per page), and every list query has an index.

## 6. Privacy between spaces

- Every route that touches a space is under `/spaces/{spaceID}/…` and behind one shared membership check. Someone who is not a current member gets the same 404 as for a space that does not exist.
- The same shared check knows whether the space is open. Every write to a closed space gets a 409 `space_closed`, except deleting your own notes or links and leaving. It exists from ticket 06, so later write routes follow it from the start.
- Queries also filter by `space_id`, so a link ID from another space is a 404.
- **A test walks the router's own list of routes**, calls every `{spaceID}` route as an outsider and expects 404, and every write route on a closed space and expects 409 apart from the exceptions above. A new route is covered without anyone remembering to add a test.

## 7. Behaviour

### Create, invite, join
- As in UI v2: optional name, a six-character code valid for 7 days, `/join/<code>`, a new code replaces the old one.
- The join page shows the inviter's first name and the space name. Invite lookups are limited to 10 per minute per IP.
- The Pair screen (`/space`) shows both people, the space name with rename, the current invite code with "new code" while the second place is free, settings, and log out.
- After sign-in the person joins without another step. The code is kept in session storage across sign-in.
- Someone who already has a space and opens an invite: if they are alone in it and it has no links, it is replaced silently, even if they already sent out a code. That code then says the invite is no longer valid. This covers the common case of both people creating a space and inviting each other. Otherwise they are told they are already in a space and how to leave it.

### Leave and delete
- **Leaving closes the space.** Nobody new can ever join it, so a later partner never sees old notes. The remaining person can read it and delete their own notes and links, but nothing else can change. It is deleted when they leave too. Starting or joining another space means leaving this one first. The confirmation says all this.
- **Deleting an account** leaves the space, then deletes the person's record, sessions, devices, notes, saves and the links they sent, including the other person's notes on those links. The confirmation says so. It takes effect immediately in the app; backups expire on their normal schedule.
- A link can be deleted by its sender. A note can be edited or deleted by its author.

### Add a link
1. The person pastes or shares a URL. `POST /link-previews` returns a preview within 5 seconds, or the domain only.
2. Send saves the link straight away. If the preview is not ready, a job fills it in, with up to 3 attempts.
3. Only `http` and `https` URLs, max 2,048 characters. The same URL may be sent twice.

**Sharing on Android:** the installed web app registers as a share target (`GET /share`). Android often puts the link inside the text, so `/share` uses the first URL it finds in `url`, `text` or `title`. A signed-out person keeps the link through sign-in. The reverse proxy must not log the query string of `/share`.

**Sharing on iPhone:** web apps cannot appear in the iPhone share menu. `/help/sharing` explains a Shortcut that opens `/share?url=…`. The maintainer makes and publishes the Shortcut.

### Previews
- YouTube, Spotify and TikTok: their public oEmbed addresses first, then the page's Open Graph tags. Everything else, including Instagram: Open Graph tags. If nothing useful comes back, show the domain and content type, never an empty row.
- Instagram may refuse requests from servers. The feature is accepted with the fallback, and results are checked from the real server at the first deploy.
- Thumbnails are not stored. Only `https` images are used, loaded without a referrer. An image that fails to load is replaced by a neutral tile.
- **One safe HTTP client** makes every request to an address that came from a user, including push addresses. It checks the resolved IP at connection time, on every redirect, and refuses loopback, private, link-local, shared (100.64.0.0/10), multicast and IPv6-local ranges, also when written as IPv4-mapped IPv6. Ports 80 and 443 only, 3 redirects, 5 seconds, 1 MB. Limit: 30 previews per person per minute.

### Feed
- Newest first. Segments All, Unseen and Tags. Search over title, note and domain, with filters for sender and content type. Saved is its own tab.
- The server marks a link seen when the recipient opens its detail.
- While the page is visible, the app asks for changes every 30 seconds. The answer is "304 not modified" when `changed_at` has not moved.
- "Saved" is personal: each person has their own list, and the link detail shows if the other person saved it. Tags are shared by both.

### Notifications
- Web push for a new link and for a new note, to the other person only. Text: sender's first name and the link title.
- Permission is asked after the person has sent or opened their first link, never on first load. On iPhone it works only after adding the app to the home screen, and the settings say so.
- Quiet hours use the person's timezone. Notifications in quiet hours are not sent later; the unseen mark covers them. Default: off.
- A device that the push service reports as gone is removed.

## 8. The software factory

Three agent roles on GitHub Actions, working from GitHub Issues:

```
maintainer adds `ready-for-agent`
  → Developer: tests first, opens a PR
  → checks: Go, web, Docker, secret scan
  → QA agent (real app in a browser) and Reviewer agent (standards + ticket)
  → at most 2 automatic fix rounds, then `needs-human`
  → maintainer reviews, merges and deploys
```

It is adapted from a factory the maintainer already runs on another repository, not written from scratch.

Rules: a person starts every run; one agent ticket at a time; no secrets in the repo; agents cannot change `.github/`, `.githooks/` or `.claude/`, merge or deploy.

- **Who pushes:** agents only commit locally and hold a read-only token. A separate job, on a fresh machine, checks the commits, then pushes and opens the PR with a GitHub App token. The App is required because PRs opened with the default Actions token do not start other workflows. The maintainer creates the App, without permission to change workflows.
- **What agents read:** a ticket only if its author has access to the repository, and only the comments of such people. Anyone can write on a public issue.
- **Usage:** agents run on the maintainer's own Claude subscription token, only for runs the maintainer starts, never on a schedule. The limits are one ticket at a time, two fix rounds, and a turn and time limit per run.

Sonnet by default. The `hard` label (Opus) goes on sign-in, spaces and invites, safe fetching, and account deletion, and the maintainer reads those PRs line by line.

What this repo needs:
- **Two people in QA.** Two separate browser sessions, signed in through test sign-in, so QA can send a link as one person and open it as the other.
- **Recorded previews.** `PREVIEW_MODE=fixtures` answers from saved responses. QA and tests never call outside services.
- **QA uses `http://localhost:3000`**, not `127.0.0.1`, because the session cookie is `Secure`.
- **No skipped database tests.** Today they are skipped silently without a database. In CI and in `make check` a missing database is a failure.

### Superpowers and the factory
Both stay, for different jobs:

| Work | Process |
|---|---|
| Deciding what to build, specs, design changes, investigating a hard problem | An interactive session with superpowers |
| Building a ticket labelled `ready-for-agent` | The factory. Agents follow `.github/factory/*.md` and `docs/standards.md`, not superpowers |
| Building a ticket labelled `ready-for-human` | A person, on a normal branch, with or without help |

### Working by hand
- Every feature has the same layout, `internal/<feature>/` with handler, service and repository, and the web equivalent. `docs/standards.md` describes it with one real example from this repo.
- `make check` runs exactly what CI runs. `make dev` starts everything locally.
- A PR explains what changed, why, and what to read first.
- PRs opened by a person go through the same checks but do not start the agents.

## 9. Deployment and operations

- GitHub Actions builds two images, `web` and `api`, tagged with the commit. The server pulls them; nothing is built on the server. Deploys are started by hand.
- `/api/health` reports database state and the commit. Rollback means deploying the previous tag, so migrations only add things; removing a column happens in a later release.
- The API runs as non-root, with timeouts, request size limits and graceful shutdown. It connects as a database user that is not a superuser.
- Security headers include a content security policy that allows Google sign-in and `https` images.
- Backups: the server already runs a nightly encrypted backup to storage outside it. The maintainer adds this database to it during ticket 11, **before testers store anything**, and tests a restore then. The privacy page states how long backups are kept, as configured there.
- Logs are structured and never hold tokens, notes, full URLs or full email addresses. Server errors send an alert to a configured webhook, at most one every 10 minutes. An outside uptime check watches `/api/health`.
- Usage is counted from the database by a command (`api stats`): active spaces, links per space per week, notes per link, returning pairs. No third-party analytics.
- Host names (the app's `APP_URL` and the landing site's `SITE_URL`) and the product name come from configuration or the message file, because the product may be renamed.
- **The name and domain are final before the public beta.** Sign-ins, installed apps, notification permissions, invite links and the iPhone Shortcut are tied to the address, so moving later would break them for real users. The closed deploy may use the temporary address; testers sign in again after a move.

## 10. Build order

Each ticket is one reviewable PR unless marked. The merge of the existing `feat/core-auth` branch comes first.

| # | Ticket | Needs | Notes |
|---|---|---|---|
| 00 | Design addendum: every screen and state UI v2 left undesigned, in one document | | Interactive session, maintainer approves |
| 01 | Repo foundation: patched Next.js, Makefile, linters, CI, Docker images, commit hook, standards, updated context docs | | Interactive session, may be 2 PRs |
| 02 | Factory workflows and role files, proven with a small test ticket | 01 | Interactive session + maintainer setup |
| 03 | Finish sign-in in the API (section 4), test sign-in | 01 | `hard` |
| 04 | Design tokens, fonts, message file, app shell, shared parts, loading and error states | 00, 01 | |
| 05 | Web sign-in, session handling, log out, and the `/` redirect | 03, 04 | `hard` |
| 06 | Spaces, invites and joining: API and privacy test | 03 | `hard` |
| 07 | First-run, join and Pair screens | 05, 06 | |
| 08 | Safe HTTP client and previews | 06 | `hard` |
| 09 | Links API (add, list, delete), jobs, seen state | 08 | |
| 10 | Feed, add-link and link detail screens | 07, 09 | |
| 11 | **First deploy**, closed: only the maintainer and testers; backup and restore test | 10 | Maintainer; check previews from the server |
| 12 | Notes from both people | 10 | |
| 13 | Installable app, Android sharing, sharing help page | 10 | |
| 14 | Notifications, settings, quiet hours | 12, 13 | |
| 15 | Saved | 10 | |
| 16 | Tags | 10 | |
| 17 | Search and filters | 12, 16 | |
| 18 | Leave a space, delete an account | 12 | `hard` |
| 19 | Landing, privacy and terms: a separate website in its own repository | 10 | Not built by this repo's factory. Maintainer approves the legal text |
| 20 | Alerts, `api stats`, limits, security headers | 11 | |
| 21 | Design pass over all screens | 14, 15, 17, 18 | |
| 22 | **Public beta** | 19, 20, 21, final name and domain | Maintainer |

"Closed" at ticket 11 means an `ALLOWED_EMAILS` list that is checked at sign-in. Leaving it empty opens sign-in to everyone.

Ticket 00 is done: `2026-12-23-screens-design.md`. Its section 2 says which ticket builds which screen.

## 11. Done means

The beta opens when, on the live site:
1. Two people with ordinary Google accounts can sign in, form a space, and send each other a link with a note, from a phone and a desktop.
2. A link shared from the YouTube app on Android reaches the other person as a notification.
3. Reloading keeps you signed in, and logging out ends the session on the server.
4. The outsider test covers every space route.
5. A backup has been restored successfully.
6. Account deletion works, and the landing site with the privacy and terms pages is live.

After the beta, billing gets its own spec, informed by real use. Until then there is no billing code and no plan limit.

## 12. Changes to existing decisions

Ticket 01 applies these to the `context/` files and `CLAUDE.md`, and removes references to private notes and personal workflow from them:
- Reverse proxy: the server's existing one, not Caddy.
- Cookie path `/api/auth` in both the architecture file and the session design.
- Invariant 1 stays (two members per space) and gains "enforced by the database".
- Invariant 4: no billing code until a billing spec is approved.
- Invariant 7 (iPhone share extension) moves to "when a native app exists"; Android sharing takes its place as the sharing path that must never break.
- Notifications: web push now, Expo push only with a native app.
- The factory described here replaces the one named under "Delivery workflow".
- `code-standards.md` is replaced by `docs/standards.md`.

## 13. Left to the builder

Package names inside a feature, exact SQL and indexes, component structure, the push and migration library wiring, retry timing, and test helpers, as long as the rules above hold.

## 14. Calls made here that the maintainer did not explicitly choose

- Leaving closes a space for good (section 7).
- Deleting an account deletes the links that person sent.
- Notifications during quiet hours are dropped, not delayed.
- An invite silently replaces a space that has one person and no links, even if its code was already sent out.
- A closed space is read-only, except for deleting your own notes and links.
- The final name and domain are chosen before the public beta.
- Sessions renew while in use, instead of ending 30 days after sign-in.
- Saved is personal; tags are shared.
- The first deploy is limited to a list of emails.

## 15. Changes after approval

2026-12-23, decided by the maintainer:
- The landing, privacy and terms pages move out of this repository into a separate website (sections 3, 9, 10 and 11).
- The missing screens are designed and approved. Saved is a tab only, not also a feed segment (section 7).

2026-12-23, following from the screens and the factory plan:
- Pages for notification settings, leaving and deleting an account have their own routes, and `/help/iphone` became `/help/sharing` (sections 3 and 7).
- Agent commits are checked and pushed by a separate job, and agents read only text from people with access (section 8).
- The design pass (ticket 21) waits for notifications and Saved too, so it covers every screen in the app.
