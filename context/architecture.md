# ThreadLink: Architecture

Status: Recommended, not locked. This deviates from the PRD's "Recommended Tech Stack" (Section 3.2) on the backend: the team chose a self-built Go API over Supabase for language familiarity (decided 2026-07-08). It also deviates from the PRD's scope for web, which specified read-only: web now has full write parity with mobile except for OS share-sheet handoff, which browsers don't support (decided 2026-07-08, see Invariant 2). Everything else still follows the PRD recommendation. Revisit once the prototype (PRD Section 8, step 3) is validated with real pairs. The security design for web's expanded write surface (CSRF, browser session handling) was decided 2026-07-09, see `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md` and Invariant 2; it is not yet implemented.

Update 2026-12-05: the first release is web + API only, deployed to a self-managed server. Mobile follows later but shares design tokens with web.

Changed 2026-12-22: `docs/superpowers/specs/2026-12-22-launch-design.md` is the approved launch design. Where this file disagrees with it, the launch design wins. The changes it makes to this file are marked "Changed 2026-12-22".

Changed 2026-12-27: a space holds a group and a person can be in several, see `docs/superpowers/specs/2026-12-27-group-spaces-and-saas-design.md`. "Pair" below means a space.

## Stack

| Layer | Technology | Role |
|---|---|---|
| Mobile (iOS + Android) | React Native (Expo) | Single codebase for both mobile platforms; fast iteration; supports native Share Extension / Share Sheet integration |
| Web | Next.js, sharing design tokens (and API types) with mobile | Full write-parity client (pair creation/invite, manual link paste, notes, tags, bookmarks). Web and mobile share tokens (`packages/design-tokens`) and API types, not necessarily components, since React DOM and React Native components differ; share component logic only where it is genuinely portable. No OS share-sheet equivalent, browsers don't expose one. |
| Backend | Go with `chi` router | Single service owning all business logic, auth verification, and data access. Chosen over Supabase because the team is more comfortable writing Go than configuring a platform. `chi` chosen over plain `net/http` for its middleware chaining, needed by Invariant 8's shared pair-membership middleware (decided 2026-07-09, see `docs/superpowers/specs/2026-07-09-monorepo-skeleton-design.md`); chosen over `echo` for staying a thin layer over `net/http` rather than a fuller framework. |
| Database | PostgreSQL. Docker Compose for local development; in production a Postgres container on the same VPS as the API (decided 2026-12-05, see Deployment), with scheduled off-server backups | Single source of truth. No Supabase involved anywhere in the stack. |
| Auth | Google/Apple ID token verified directly in Go, custom-issued JWT (access + refresh) sent via `Authorization: Bearer` header | No third-party auth-as-a-service. Google and Apple already handle the login UI and identity proof; Go only verifies their token and issues its own session. |
| Realtime | Polling: while the page is visible the client asks every 30 seconds, with an ETag, for the unread links of the open space, or for `GET /me` on pages about all spaces | Simpler than a WebSocket server, no connection lifecycle to manage. Push notifications (below) cover the background/instant case. Revisit only if polling proves too slow in practice. |
| Push notifications | Web push, sent by the Go API | Changed 2026-12-22: web push now. Expo push only when a native app exists. |
| Link metadata | Public oEmbed addresses for YouTube, Spotify and TikTok, then Open Graph tags, fetched by the Go API (changed 2026-12-22) | Fetches title, thumbnail, and OG data from an arbitrary URL server-side. Because it fetches user-submitted URLs, it is also the component with the highest SSRF risk, see Invariant 10. |

## System boundaries

- Mobile app (Expo/React Native) owns: UI, iOS Share Extension target, Android Share Sheet intent handling, push notification registration and display, secure token storage (Expo SecureStore).
- Web app (Next.js) owns: feed UI, auth sign-in, share/compose UI (manual link paste, sender/receiver notes, tags, bookmarks), in-memory (not localStorage) access-token storage for the session, with the refresh token held in an `httpOnly` cookie (see `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`). Same write capability as mobile except OS share-sheet handoff, which has no browser equivalent.
- Go API service owns: all business logic, auth token verification and session issuance, all database access, the feed endpoint clients poll, and the metadata-scraping endpoint. It is the only component that talks to Postgres and the only component that makes outbound requests to arbitrary third-party URLs.
- No client (mobile or web) ever queries Postgres directly. All data access goes through the Go API.

## Storage model

- PostgreSQL is the single source of truth: spaces, their members, links (with fetched metadata), notes, tags, tag-to-link associations, bookmarks, notification preferences. No client-side-only state that isn't a cache of this data.
- Realtime: feed updates are read via polling (see Stack table above), not pushed by the database.
- Added 2026-12-26: links that could not be sent wait in the browser's localStorage, per person and space, until they are sent, removed or the person logs out. Nothing else personal is stored there.
- No file storage layer in MVP: link thumbnails are hotlinked from the source's Open Graph image URL, not re-hosted.

## Auth and access model

- Sign in with Google or Apple only (per PRD F-01), no email/password in MVP. Decided 2026-12-05: the first release (web + API) ships Google only; Apple is added together with the mobile work (it also requires an Apple Developer account and a backend verifier).
- Flow: client obtains an ID token from the Google/Apple SDK, sends it to the Go API, Go verifies the token's signature against Google's/Apple's published public keys (JWKS) and checks its `aud` (matches this app's client ID), `iss`, and `exp` claims. Only after that verification does Go issue its own short-lived access JWT plus a longer-lived refresh token.
- Access tokens are short-lived (target: 15 minutes) so a leaked token has a small window of use. Refresh tokens are longer-lived but are stored server-side (hashed, not plaintext) so they can be individually revoked, for example on logout or if a device is compromised, which a pure stateless JWT cannot do without this record. On web, the refresh token is transported in an `httpOnly` cookie scoped to the browser-visible path `/api/auth` (the reverse proxy strips `/api` before the Go API sees it, see Deployment). Changed 2026-12-22: the earlier path covered only refresh, so logout never received the cookie. It exists so that the session survives a page reload; see `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md` for the CSRF defense this requires. On mobile, both tokens are held via Expo SecureStore, no cookie involved.
- A user joins a space via its invite link or code; joining requires no separate confirmation step. Changed 2026-12-27: a person can be in up to 20 spaces. The link and the code are the same eight-character value. It works for seven days and for several people, until the owner turns it off. Every member can see it, so that anybody can pass it on.
- Added 2026-12-27: the owner of a space is the member who joined first. It is worked out from the members, not stored. Only the owner removes members, changes the invite, and deletes what others sent or wrote.
- Every data row (link, note, tag, bookmark) belongs to exactly one space; access control is enforced by membership. Every member can see everything in the space. Because this project does not use Supabase Row Level Security or any database-level policy engine, this check has no safety net below the application layer, see Invariant 8 below.

## Deployment

Changed 2026-12-22: the server's existing reverse proxy replaces Caddy. Details are in section 9 of the launch design.

- **Shape:** Docker Compose on one server with the web app, the API and Postgres. The web and API ports are open only to the server itself. Postgres has no published port.
- **Routing:** the server's nginx sends `/api/*` to the API with the `/api` prefix removed, and everything else to Next.js. The web app and the API share one origin, so the web app needs no CORS. Local development and QA do the same with a Next.js rewrite.
- **Address:** comes from configuration, never from application code. The product may be renamed.
- **Cookies:** the refresh cookie is host-only (no `Domain`), with `Path=/api/auth`. `SameSite=Strict` treats sibling subdomains as the same site, so the required custom header is not optional.
- **Images:** built in GitHub Actions and tagged with the commit. The server only pulls them. Deploys are started by hand.
- **Migrations:** applied by the API when it starts, under a database lock. They only add things, so the previous image keeps working after a rollback. `000009_group_spaces` is the one exception, made before the first deploy.
- **Web headers:** set by Next.js, not by nginx. `apps/web/proxy.ts` makes a content security policy with a new nonce for each page, so a proxy or CDN must never cache pages (added 2026-12-26).
- **Backups:** stored outside the server, with a tested restore, before testers store anything.
- **Previews and Docker networks:** the block list in Invariant 10 must cover Docker's own ranges (for example `172.16.0.0/12`), or a preview could reach Postgres. This needs a test.

## Delivery workflow

Changed 2026-12-22: tickets are built by the software factory described in section 8 of the launch design, or by a person. Both follow `docs/standards.md` and the same checks. `CLAUDE.md` says which process fits which work.

## Invariants

Rules this codebase must never violate:

1. A space never has more than 20 members, and the database enforces it: each member holds a slot from 1 to 20, one person per slot (changed 2026-12-27).
2. The web app has full write parity with mobile (pair creation/invite, manual link paste, sender/receiver notes, tags, bookmarks), decided 2026-07-08, deviating from the original PRD-specified read-only web scope. The only capability web cannot replicate is native OS share-sheet handoff, since browsers have no equivalent; web sharing was manual-paste only (changed 2026-12-26: the installed web app is in the Share menu on Android, see Invariant 7; an iPhone needs a Shortcut). Every API handler must therefore treat mobile and web clients identically for authorization purposes (see Invariant 8); nothing may gate a write action on client platform. The security design for this expanded write surface (CSRF protection, browser session/token handling), decided 2026-07-09 in `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`, must be implemented before any web write endpoint ships: `/auth/refresh` and `/auth/logout` are the only endpoints that rely on the refresh-token cookie and require the `SameSite=Strict` + required-custom-header CSRF defense described there; all other write endpoints authenticate via `Authorization: Bearer` and are already outside CSRF's threat model.
3. No in-app media playback. Opening a link always hands off to the native app or system browser; ThreadLink never embeds a video/audio player.
4. No billing code until a billing spec is approved (changed 2026-12-22). The launch is free.
5. Link metadata fetch failures must degrade gracefully. If the Open Graph scrape fails, fall back to showing the URL's domain and favicon; never render a broken or empty card.
6. Notifications must respect quiet hours and per-type preferences from day one. Do not ship a notification path that bypasses user-configured quiet hours.
7. Sharing a link from another Android app into the installed web app must never break (changed 2026-12-22). When a native app exists, the iOS Share Extension gets the same priority.
8. Every API handler that touches pair-scoped data must explicitly verify the requesting user is a member of that pair before reading or writing anything. A write checks it again inside its transaction, once it has the lock of the space, so somebody removed a moment ago cannot write anymore (added 2026-12-27). There is no Row Level Security or database policy engine enforcing this as a fallback, so a missed check is a real cross-pair data leak. Implement this as one shared middleware/helper used by every such handler, not a check repeated ad hoc per handler, so it cannot be forgotten in a new one.
9. All database queries use parameterized statements (via the standard library's `database/sql` placeholders or a query builder), never string-concatenated SQL. The application connects to Postgres with a least-privilege role, not a superuser.
10. The Open Graph metadata scraper must never fetch localhost, link-local, or private IP ranges (including cloud metadata endpoints such as `169.254.169.254`), must not follow a redirect into those ranges, must enforce a request timeout, and must cap the response body size it reads. This is a Server-Side Request Forgery (SSRF) boundary: the scraper fetches arbitrary user-submitted URLs, so it is the component most exposed to a malicious input.
11. Secrets (database connection string, JWT signing key, Google/Apple OAuth client credentials) are read from environment variables and never committed to git. `.env*` is already covered by `.gitignore`.
12. The Go API's CORS policy allows only known origins (the web app's domain), never a wildcard `*`, since the API accepts an `Authorization` header that a permissive CORS policy could expose to an unrelated origin.
13. All traffic to the Go API is over HTTPS in every environment except local development. A bearer JWT sent over plain HTTP is readable to anyone on the network path.

## AI / background tasks

None in MVP. AI recommendations and link suggestions are explicitly out of scope (PRD Section 7).

## Git workflow

Strategy: GitHub Flow. `main` is always deployable.

- Each implementation unit (one superpowers plan) gets its own short-lived branch, named `feat/<unit-slug>` (or `fix/...`, `chore/...` matching Conventional Commits type).
- Merge to `main` only after the unit's task review (and, once tests exist, after they pass).
- Delete the branch after merge.
- Commit messages follow Conventional Commits (feat/fix/docs/chore/refactor/test).
- Commit messages never include a `Co-Authored-By: Claude` (or any AI attribution) trailer.
- No GitFlow-style develop/release/hotfix branches until there is a real multi-environment release cadence to justify them.
