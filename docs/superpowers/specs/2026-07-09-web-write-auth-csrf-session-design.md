# Web Write Auth: CSRF and Session Handling Design

Date: 2026-07-09
Status: Approved

## Goal

Close the security gap flagged in `context/architecture.md` (Status note, Invariant 2): web now has full write parity with mobile, but CSRF protection and browser session/token handling for that write surface had not been designed. This spec decides how the web client authenticates its requests and how session persistence works across page reloads, without weakening any existing invariant (Invariant 8 pair-membership checks, Invariant 12 CORS allowlist, Invariant 13 HTTPS-only).

## Approach considered

Starting point already fixed by `architecture.md`: access tokens are short-lived JWTs sent via `Authorization: Bearer`, refresh tokens are longer-lived and stored server-side hashed (individually revocable), and the web app was noted to use in-memory (not localStorage) token storage.

The open question was whether "in-memory" applied to the refresh token too. Pure in-memory session state means the user is logged out on every page reload or new tab, since JavaScript memory doesn't survive a navigation. The alternative, storing the refresh token in an `httpOnly` cookie, persists the session across reloads but reintroduces CSRF risk, because cookies are sent by the browser automatically on any request to that domain, including ones triggered by a malicious third-party page.

The user chose to persist the session: refresh token moves to an `httpOnly` cookie, access token stays in memory. This trade favors normal user experience (no forced re-login on every refresh) over the marginal extra safety of pure in-memory storage, and is only safe because of the CSRF mitigations below.

For the CSRF defense on the resulting cookie-backed endpoints, three approaches were compared:

- **A. `SameSite=Strict` only.** Simplest, relies entirely on browser enforcement. No second layer if a cookie is ever misconfigured.
- **B. `SameSite=Strict` + a stateful CSRF token (double-submit pattern).** The traditional, most broadly applicable defense, but requires the server to generate, store or sign, and validate a token on every protected request. Disproportionate for a design where only two endpoints touch the cookie.
- **C. `SameSite=Strict` + a required custom request header.** A browser cannot attach a custom header to a plain HTML form submission, only to a `fetch`/`XHR` call, which for a cross-origin request forces a CORS preflight first. Since CORS is already locked to known origins (Invariant 12), this gives a second, independent layer without any server-side token state.

**Approach C was chosen.** It gives defense-in-depth (two independent browser mechanisms, `SameSite` and CORS-preflight enforcement, both have to fail for CSRF to succeed) at the implementation cost of a single header check, appropriate for a surface limited to two endpoints.

## Scope

Only two endpoints rely on the refresh-token cookie and need this protection: `POST /auth/refresh` and `POST /auth/logout`.

Every other write endpoint (pair invite, manual link paste, sender/receiver notes, tags, bookmarks) authenticates via the `Authorization: Bearer` header, which is not an ambient credential: a third-party page cannot read the in-memory access token or force the browser to attach it. These endpoints were already safe from CSRF before this design and require no new protection.

The mobile app is unaffected. It has no cookie-based flow (Expo SecureStore + Bearer header per `architecture.md`'s System boundaries), so nothing in this design changes mobile behavior.

## Deployment assumption

This design assumes the web app and the Go API share a registrable domain (site) via different subdomains, for example `app.threadlink.app` and `api.threadlink.app` (exact subdomains deferred to deploy time, matching how the database provider is deferred in `architecture.md`). `SameSite=Strict` cookies are sent between subdomains of the same site, so this assumption is what makes Approach C's first layer work. If the web and API domains ever end up on genuinely unrelated domains (not subdomains of one registrable domain), this assumption must be revisited, since `SameSite=Strict` would then block the cookie entirely and a different mechanism would be needed.

**Update 2026-12-05:** the deployment is now a single host, `threadlink.madebytl.com`, with Caddy routing `/api/*` to the Go API (prefix stripped) and everything else to Next.js. Web and API share an origin, which satisfies the assumption above. Two consequences for the cookie below: `Path` is `/api/auth/refresh` (the path the browser sees), and `Domain` is **not set** (host-only cookie), so it is not sent to other `*.madebytl.com` subdomains. Because those sibling subdomains are same-site under `SameSite=Strict`, the custom header requirement below is the layer that blocks them; do not drop it. See `context/architecture.md` Deployment.

## Refresh token cookie

- `httpOnly`: not readable by JavaScript, mitigates token theft via XSS.
- `Secure`: only sent over HTTPS, consistent with Invariant 13.
- `SameSite=Strict`: not sent on any cross-site request, including top-level navigations from another site.
- `Path=/api/auth/refresh` (originally `/auth/refresh`, changed 2026-12-05 for the `/api` proxy prefix): the cookie is only attached to requests to the refresh endpoint, not to every API call, narrowing the endpoints that need to reason about it to logout as well (logout clears it explicitly rather than relying on the browser to send it).
- `Domain`: not set (host-only cookie, changed 2026-12-05). Web and API now share one host, so no cross-subdomain scoping is needed, and omitting it keeps the cookie away from sibling `*.madebytl.com` subdomains.

## CSRF header requirement

`POST /auth/refresh` and `POST /auth/logout` require a request header, for example `X-ThreadLink-Client: web`, and reject the request (before touching session logic) if it's missing or has an unexpected value. This is not a secret and is not per-user; its only purpose is to force the request through `fetch`/`XHR`, which triggers CORS preflight for cross-origin calls, which Invariant 12's origin allowlist then blocks for any non-ThreadLink origin.

## Refresh and logout flow

- The web client holds the access token in memory only. When an API call returns 401 (access token expired or missing), the client calls `/auth/refresh` once, silently, then retries the original request.
- If `/auth/refresh` also fails (refresh token expired, invalid, or revoked), the client treats the session as over: clears in-memory state and redirects to login. No further retry.
- Logout clears the refresh-token cookie client-side (server response sets it expired) and revokes that refresh token's server-side record, using the same per-token revocation mechanism `architecture.md`'s Auth and access model already specifies for refresh tokens.

## Edge cases

- **Multiple tabs**: each tab has its own in-memory access token (lost independently on reload), but all tabs in the same browser share the one refresh-token cookie, so any tab can silently refresh as long as the cookie/server record is still valid.
- **Manual revocation** (for example a future "log out of all sessions" action): revoking the server-side refresh token record immediately makes every tab's next silent-refresh attempt fail and fall through to the login redirect. No separate mechanism is needed for this to propagate; it falls out of the flow above.

## Non-goals

- No changes to mobile auth. No changes to how pair-membership authorization works (Invariant 8). No CSRF token service or stored-token table, superseded by Approach C.
