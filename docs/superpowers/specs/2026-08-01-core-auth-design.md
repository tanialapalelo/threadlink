# Core Auth Design: Google Sign-In, JWT Access Tokens, Refresh Tokens

Date: 2026-08-01
Status: Approved

## Goal

`context/architecture.md`'s Auth and access model describes the intended shape of ThreadLink's auth (Google/Apple ID token verification, custom-issued access + refresh JWTs, server-side hashed refresh tokens) but none of it has been designed as a buildable unit or implemented. The approved web write CSRF/session design (`docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`) assumes this foundation already exists. This spec is that foundation: how a user actually signs in, how tokens are issued, stored, and revoked, so the CSRF/session design has something to attach to.

## Scope

Covers: Google sign-in verification, access + refresh token issuance, the `users` and `refresh_tokens` tables, and the `/auth/google`, `/auth/refresh`, `/auth/logout` endpoints (unprotected by CSRF here, see Non-goals).

Out of scope: Apple sign-in (deferred, see below), pair creation/invite (separate future unit, has no dependency on this one beyond needing a signed-in user), the CSRF header check itself and the refresh-token cookie's exact attributes (already fully specified in the 2026-07-09 CSRF/session design, this spec only builds the endpoints that design protects).

## Provider: Google only for now

`context/project-overview.md` and `architecture.md` call for both Google and Apple sign-in. Apple's requirement is triggered by shipping on the iOS App Store alongside another third-party login, which doesn't apply yet since `apps/mobile` is deferred (no owner, no App Store submission planned). Building Apple verification now would mean setting up a Services ID and private key for a client (mobile) that doesn't exist. Google-only is implemented now; Apple is added as a fast-follow when mobile work actually starts. This does not block or complicate adding Apple later: `users.google_sub` becomes one of two nullable provider-ID columns instead of the only one, existing rows are unaffected.

## Token design

**Access token**: a signed JWT (`golang-jwt/jwt/v5`, HS256, secret from `JWT_SIGNING_KEY` env var), 15-minute expiry per `architecture.md`. Verified by signature only, no database lookup, since it's checked on every authenticated request and needs to be cheap (this is what Invariant 8's pair-membership middleware will sit behind, once pairs exist).

**Refresh token**: NOT a JWT. A random 256-bit value (`crypto/rand`), given to the client as-is. The server stores only a SHA-256 hash of it (not bcrypt: this is a high-entropy random value, not a guessable password, so a slow adaptive hash buys nothing and would slow down every refresh check) alongside `user_id`, `expires_at`, and `revoked_at`. A JWT-format refresh token was considered and rejected: revocability requires a database check on every use regardless of format, so a signature adds verification cost without removing the database dependency.

**Refresh token lifetime**: 30 days. Long enough that normal day-to-day use never forces a re-login, short enough that an abandoned session doesn't stay valid indefinitely.

## Data model

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    google_sub TEXT UNIQUE NOT NULL,
    email TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

`google_sub` is Google's stable, unique subject identifier for the user (the `sub` claim in their ID token), not the email, since a Google account's email can change but its `sub` cannot. No `pairs` or `pair_members` tables here, pair creation is a separate unit and doesn't gate on anything in this spec beyond "a signed-in user exists."

## Schema migration tooling

No migration tool exists yet in `apps/api`, and this is the first unit that needs real tables. **`golang-migrate`** is chosen: a standalone versioned-SQL-file tool (plain `up`/`down` `.sql` files, no ORM or codegen layer), works directly with `database/sql`, matches Invariant 9's plain-parameterized-SQL approach without adding a new query-generation step to learn. Considered and passed over: `goose` (comparable weight, no concrete advantage here), `sqlc` (adds a codegen step for type-safe queries, more tooling than this unit's scope justifies, revisit if hand-written query/scan code becomes unwieldy as the schema grows).

## Postgres driver

**`jackc/pgx/v5`** (via its `database/sql`-compatible `pgx/v5/stdlib` package), the actively maintained modern default, over the older `lib/pq` (in maintenance mode, no new features).

## Google ID token verification

**`google.golang.org/api/idtoken`**, Google's own Go library for verifying ID tokens: fetches and caches Google's published JWKS, checks the signature, and validates `aud`/`iss`/`exp` for you. Hand-rolling JWKS fetching/caching for a security-critical verification path is unnecessary risk when a maintained official library does it.

## Endpoints

- **`POST /auth/google`**: body contains the Google ID token. Verifies it via `idtoken`, looks up the user by `google_sub` (creates one if this is a first sign-in), issues an access token and a refresh token, stores the refresh token's hash. Returns the access token in the response body and sets the refresh-token cookie (attributes per the 2026-07-09 CSRF/session design).
- **`POST /auth/refresh`**: reads the refresh-token cookie, hashes it, looks up a matching non-revoked, non-expired row, issues a new access token. CSRF header check per the 2026-07-09 design (not re-specified here).
- **`POST /auth/logout`**: reads the refresh-token cookie, hashes it, sets `revoked_at` on the matching row, clears the cookie client-side. CSRF header check per the 2026-07-09 design.

## Non-goals

- No Apple sign-in yet (see Provider section).
- No CSRF header check specification here, that's fully specified in `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`; this spec only builds the two endpoints that design protects.
- No pair creation/invite endpoints.
- No `GET /auth/me` or similar, not needed by the refresh-on-401 flow the CSRF/session design already specifies.
- No rate limiting on `/auth/google` or `/auth/refresh`, out of scope for this unit, revisit if abuse becomes a real concern.
