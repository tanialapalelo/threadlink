# Repo Foundation (ticket 01) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One command checks the whole repo, one command runs it, CI does the same on every PR, and the docs say what is true today.

**Architecture:** Next.js in `apps/web` and the Go API in `apps/api` stay separate programs. Next.js forwards `/api/*` to the API with the prefix stripped. The API applies its own migrations at startup.

**Tech Stack:** Go 1.26.5, chi 5.3.1, golang-migrate 4.20.1, Postgres 16, Next.js 16.5.3, React 19.3.1, Vitest 5.1.2, Node 24, Docker, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-22-launch-design.md` (sections 3, 5, 8, 9 and 12)

## Global Constraints

- Two PRs: tasks 1 to 5, then tasks 6 to 8.
- Conventional Commits, first line at most 72 characters. No `Co-Authored-By` or other AI attribution.
- The repo is public: no secrets, personal details, server details, private-note paths or other projects.
- Database tests never skip. No database means failure.
- Published ports bind to `127.0.0.1` only.
- Dockerfiles must build with and without buildx, so no `RUN --mount`.
- Merged migrations are never edited.
- Keep TypeScript 5 and ESLint 9: `eslint-config-next` 16.5.3 needs TypeScript below 6.1.
- No sign-in work here. Refresh, logout, the cookie path and wiring auth into the server are ticket 03.

## Review Focus

1. The database goes away while the API runs: health answers 503 within 2 seconds, and recovers by itself.
2. Two copies start together on an empty database: both start, migrations apply once.
3. The database is unreachable at startup: the API exits with a clear message that does not contain the password.
4. Tests run without a database: they fail and say how to start one.
5. An unknown path under `/api/`: the API's 404 comes back, not a Next.js page.

---

## Before task 1 (maintainer)

- [ ] Push `feat/core-auth`, open a PR, merge it into `main`.
- [ ] Push `docs/launch-spec`, open a PR, merge it into `main`.
- [ ] Create `chore/repo-foundation` from the updated `main`.

---

### Task 1: Commit rules and ignore rules

**Files:**
- Create: `.githooks/commit-msg`, `.gitmessage`, `scripts/test-commit-msg.sh`
- Modify: `.gitignore`, `.claude/settings.json`

**Interfaces:**
- Produces: `.githooks/commit-msg <file>`, exit 0 to accept and 1 to reject. The factory uses it later.

- [ ] **Step 1: Write the failing test** `scripts/test-commit-msg.sh`. It runs the hook on each message and exits 1 if any result is wrong:

| Message | Expected |
|---|---|
| `feat(api): add version to health` | accept |
| `chore: update next` | accept |
| `Merge branch 'main'` | accept |
| `Add version` | reject |
| `feat: Add version` | reject |
| `feat: add version.` | reject |
| `feat: ` followed by 80 letters | reject |
| `feat: add version` with a `Co-Authored-By: X <x@example.com>` line | reject |
| empty | reject |

- [ ] **Step 2: Run** `bash scripts/test-commit-msg.sh`. Expected: fails, the hook does not exist.
- [ ] **Step 3: Write the hook** (bash, executable). Types: `feat fix test refactor docs chore perf ci build style`. Optional lowercase scope, optional `!`. On rejection it prints the expected format and one example. Lines starting with `#` are ignored.
- [ ] **Step 4: Run the test again.** Expected: exit 0.
- [ ] **Step 5: Other files.**
  - `.gitmessage`: the format, the types, and scopes `api web db auth spaces links notes factory repo`.
  - `.gitignore`: add `*.pem`, `*.key`, `*.dump`, `*.sql.gz`, `/backups/`, `/.factory/`, `/qa-artifacts/`, `coverage/`, `*.tsbuildinfo`, `.claude/settings.local.json`, `ThreadLink_PRD.pdf` (marked confidential).
  - `.claude/settings.json`: add `"attribution": {"commit": "", "pr": ""}` and keep the existing permissions.
- [ ] **Step 6: Turn it on and commit.**

```bash
git config core.hooksPath .githooks && git config commit.template .gitmessage
git add .githooks .gitmessage .gitignore .claude/settings.json scripts/test-commit-msg.sh
git commit -m "chore(repo): add commit rules and stricter ignores"
```

---

### Task 2: Web app: safe versions, tests, and the `/api` forward

**Files:**
- Modify: `apps/web/package.json`, `package-lock.json`, `next.config.ts`, `app/page.tsx`, `app/layout.tsx`, `app/globals.css`, `.env.example`, `README.md`
- Create: `apps/web/vitest.config.mts`, `vitest.setup.ts`, `app/page.test.tsx`, `next.config.test.ts`
- Delete: the unused starter SVGs in `apps/web/public/`; keep the folder with a `.gitkeep`, the Docker image copies it

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `lint`, `typecheck`, `test`; build variable `API_INTERNAL_URL` (default `http://localhost:8080`).

- [ ] **Step 1: Update packages.** Install in one command per group; `@types/node` must move to 24 together with Vitest or npm refuses.

```bash
cd apps/web
npm i -E next@16.5.3 react@19.3.1 react-dom@19.3.1
npm i -DE @types/node@24 eslint-config-next@16.5.3 vitest@5.1.2 @vitejs/plugin-react@6.4.0 jsdom@31.3.0 @testing-library/dom@10 @testing-library/react@16.3.3 @testing-library/jest-dom@8.0.0
npm audit fix
npm audit
```

Expected: the last command prints `found 0 vulnerabilities`. If a newer advisory appears, update that package within its major version.

- [ ] **Step 2: Test setup.** `vitest.config.mts`: React plugin, alias `@` to the app folder, `jsdom`, setup file, include `**/*.test.{ts,tsx}`, exclude `node_modules` and `.next`. `vitest.setup.ts`: import `@testing-library/jest-dom/vitest` and run `cleanup` after each test. Scripts: `"test": "vitest run"`, `"typecheck": "next typegen && tsc --noEmit"`.
- [ ] **Step 3: Write the failing tests.**

```tsx
// app/page.test.tsx
test("shows the product name", () => {
  render(<Home />);
  expect(screen.getByRole("heading", { name: "ThreadLink" })).toBeInTheDocument();
});
```

```ts
// next.config.test.ts
test("forwards /api to the API without the prefix", async () => {
  expect(await nextConfig.rewrites!()).toEqual([
    { source: "/api/:path*", destination: "http://localhost:8080/:path*" },
  ]);
});
test("builds a standalone server", () => {
  expect(nextConfig.output).toBe("standalone");
});
```

- [ ] **Step 4: Run** `npm test`. Expected: all three fail.
- [ ] **Step 5: Implement.**
  - `next.config.ts`: `output: "standalone"`, `poweredByHeader: false`, and the rewrite above with the target from `API_INTERNAL_URL`.
  - `app/page.tsx`: a `main` with the `h1` "ThreadLink", nothing else. The design comes in ticket 04.
  - `app/layout.tsx`: title "ThreadLink", description "A shared inbox for the links you send each other". Remove the Geist fonts here, and their variables and the dark-mode block in `globals.css`.
  - `.env.example`: `API_INTERNAL_URL=http://localhost:8080` replaces `NEXT_PUBLIC_API_BASE_URL`.
  - `README.md`: the commands in this app, in place of the starter text.
- [ ] **Step 6: Run** `npm test && npm run lint && npm run typecheck && npm run build`. Expected: all pass and `.next/standalone/server.js` exists.
- [ ] **Step 7: Commit** `chore(web): update next and add tests and the api forward`

---

### Task 3: API: migrations at startup and database tests that cannot skip

**Files:**
- Create: `.golangci.yml` (repo root), `apps/api/migrations/embed.go`, `apps/api/internal/db/migrate.go`, `apps/api/internal/db/migrate_test.go`
- Modify: `apps/api/internal/testdb/testdb.go`, the tests in `internal/user`, `internal/refreshtoken` and `internal/handler`, `internal/db/db.go`, `docker-compose.yml`, `go.mod`

**Interfaces:**
- Produces:
  - `migrations.FS embed.FS`
  - `db.Migrate(dsn string) error`
  - `db.Connect(ctx context.Context, dsn string) (*sql.DB, error)`, now with a context
  - `db.Querier` gains `QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)`
  - `testdb.New(t *testing.T) *sql.DB`, a new migrated database per test, dropped afterwards. Replaces `BeginTx`.

- [ ] **Step 1: Database for development.** In `docker-compose.yml` rename the service to `db`, pin the image to the current `postgres:16.x-alpine`, and publish `127.0.0.1:5433:5432`. Port 5433 avoids a Postgres already installed on the computer. Run `docker compose up -d --wait db`.
- [ ] **Step 2: Write the failing tests** in `migrate_test.go`. They create their own empty database, because `testdb` depends on this package.

```go
func TestMigrateTwiceIsFine(t *testing.T)       // second call returns nil
func TestMigrateFromFourCopies(t *testing.T)    // 4 goroutines on one empty database, every error is nil
func TestMigrateHidesPassword(t *testing.T) {   // Review Focus 3
	err := db.Migrate("postgres://u:hunter2@127.0.0.1:1/x?sslmode=disable")
	if err == nil || strings.Contains(err.Error(), "hunter2") {
		t.Fatalf("got %v, want an error without the password", err)
	}
}
```

- [ ] **Step 3: Run** `go test ./internal/db/...`. Expected: build failure, `Migrate` undefined.
- [ ] **Step 4: Implement `Migrate`** with golang-migrate 4.20.1, the `iofs` source and the `database/pgx/v5` driver. `migrate.ErrNoChange` counts as success. golang-migrate already holds a Postgres lock. Run `go mod tidy`; this also moves `golang-jwt` and `google.golang.org/api` to direct dependencies, where they belong.
- [ ] **Step 5: Run the tests.** Expected: pass.
- [ ] **Step 6: Replace `testdb.BeginTx` with `testdb.New`.** It reads `TEST_DATABASE_URL`, default `postgres://threadlink:threadlink@localhost:5433/threadlink?sslmode=disable`, creates `test_<random hex>`, migrates it, and drops it `WITH (FORCE)` at the end. If it cannot connect it calls `t.Fatalf` with a message containing `docker compose up -d --wait db`. Update the 5 existing database tests to use it.
- [ ] **Step 7: Prove nothing skips (Review Focus 4).**

```bash
go test -count=1 -race -v ./... | grep -c SKIP
TEST_DATABASE_URL=postgres://x:x@127.0.0.1:1/x go test -count=1 ./internal/user/
```

Expected: `0`, then a failure that names the compose command.

- [ ] **Step 8: Linter.** `.golangci.yml`, version 2: the default set plus `bodyclose errorlint gosec misspell nilerr noctx rowserrcheck sqlclosecheck unconvert`, formatters `gofmt` and `goimports` with local prefix `threadlink/api`. Test files are exempt from `bodyclose`, `gosec` and `noctx`. Run `gofmt -w .`, then fix what `golangci-lint run ./...` reports in the existing code. Two reports are not fixed here: the server without timeouts in `main.go` (task 4), and `clearRefreshCookie`, which gets `//nolint:unused // used by logout, ticket 03`.
- [ ] **Step 9: Commit** in two parts: `style(api): format with gofmt`, then `feat(api): run migrations at startup and require a test database`

---

### Task 4: API server: configuration, health, and clean shutdown

**Files:**
- Create: `apps/api/internal/config/config.go`, `config_test.go`, `apps/api/internal/server/server.go`, `server_test.go`
- Modify: `apps/api/cmd/api/main.go`, `apps/api/.env.example`

**Interfaces:**
- Consumes: `db.Migrate`, `db.Connect`, `testdb.New`
- Produces:
  - `config.Load(getenv func(string) string) (config.Config, error)`, with fields `Port`, `DatabaseURL`, `AppEnv`
  - `server.New(server.Deps) http.Handler`, with `Deps{DB *sql.DB; Version string; Log *slog.Logger}`. Ticket 03 adds the auth routes here.
  - `server.WriteError(w http.ResponseWriter, status int, code, message string)`, writing `{"error":"snake_code","message":"Human sentence"}`
  - `/api -healthcheck`, exit 0 when the running server is healthy

- [ ] **Step 1: Write the failing tests.**

```go
func TestLoadNeedsDatabaseURL(t *testing.T)   // error mentions DATABASE_URL
func TestLoadDefaults(t *testing.T)           // Port "8080", AppEnv "production"
func TestLoadRejectsUnknownAppEnv(t *testing.T) // only "production", "development", "test"

func TestHealthOK(t *testing.T)               // 200 {"status":"ok","database":"up","version":"abc123"}
func TestHealthWhenDatabaseIsDown(t *testing.T) // close the pool first: 503, "status":"degraded", "database":"down"
func TestUnknownPathIsJSON404(t *testing.T)   // 404 {"error":"not_found",...}
func TestPanicBecomes500(t *testing.T)        // 500 {"error":"internal"}, response does not contain the panic text
```

`AppEnv` defaults to production so that a forgotten setting is the safe one.

- [ ] **Step 2: Run them.** Expected: build failure.
- [ ] **Step 3: Implement.** The health database check has a 2-second limit. `main.go` does, in order: load config, migrate, connect, serve, and on SIGINT or SIGTERM stop accepting requests and wait up to 10 seconds. Server limits: read header 5 s, read 15 s, write 30 s, idle 60 s, headers 1 MB. Logs are JSON through `log/slog`. `var version = "dev"` is set at build time.
- [ ] **Step 4: Run** `go test -race ./... && golangci-lint run ./...`. Expected: pass, 0 issues.
- [ ] **Step 5: Try the real thing (Review Focus 1 and 3).** Start the server, check `curl localhost:8080/health`. Then `docker compose stop db`: health answers 503 within 2 seconds. `docker compose start db`: health returns to 200 without a restart. Start the API with the database stopped: it exits 1 and the log has no password.
- [ ] **Step 6: Update `.env.example`:** port 5433 in `DATABASE_URL`, add `APP_ENV=development` and `PORT=8080`, remove the Google client secret and both Apple lines.
- [ ] **Step 7: Commit** `feat(api): add config, json health and graceful shutdown`

---

### Task 5: One command to check, one to run

**Files:**
- Create: `Makefile`, `README.md`

**Interfaces:**
- Produces: `make check`, `check-api`, `check-web`, `db`, `dev`, `up`, `down`. CI and the factory call these names.

- [ ] **Step 1: Write the Makefile.**

| Target | Does |
|---|---|
| `check` | `check-hooks`, `check-api`, `check-web` |
| `check-hooks` | `bash scripts/test-commit-msg.sh` |
| `check-api` | in `apps/api`: `golangci-lint run ./...`, `go vet ./...`, `go test -race ./...` |
| `check-web` | in `apps/web`: `npm ci`, lint, typecheck, test, build |
| `db` | `docker compose up -d --wait db` |
| `dev` | `db`, then the API and `next dev` together; Ctrl+C stops both |
| `up`, `down` | whole stack in Docker (`up` works after task 6) |

`dev` sets `DATABASE_URL` for port 5433 and `APP_ENV=development` itself, so it needs no `.env` file yet.

- [ ] **Step 2: Run** `make db && make -j3 check`. Expected: exit 0.
- [ ] **Step 3: Prove it catches problems.** Break one Go test, run `make check`, expect a non-zero exit, undo. Do the same with one web test.
- [ ] **Step 4: Run** `make dev`, then `curl localhost:3000/api/health` returns the health JSON, and `curl localhost:3000/api/nope` returns the API's JSON 404 (Review Focus 5). Ctrl+C leaves nothing listening on 3000 or 8080.
- [ ] **Step 5: README:** what ThreadLink is in two sentences, what to install, `make db`, `make dev`, `make check`, the folder layout, and `git config core.hooksPath .githooks`.
- [ ] **Step 6: Commit** `build(repo): add make targets for checks and local runs`, then open PR 1.

---

### Task 6: Docker images

**Files:**
- Create: `apps/api/Dockerfile`, `apps/api/.dockerignore`, `apps/web/Dockerfile`, `apps/web/.dockerignore`
- Modify: `docker-compose.yml`

**Interfaces:**
- Produces: compose services `db`, `api`, `web`; build arguments `VERSION` (API) and `API_INTERNAL_URL` (web, default `http://api:8080`).

- [ ] **Step 1: API image.** Build on `golang:1.26.5-bookworm` with `CGO_ENABLED=0`, `-trimpath` and `-X main.version=${VERSION}`. Final stage `gcr.io/distroless/static-debian12:nonroot`, user `nonroot`, port 8080.
- [ ] **Step 2: Web image.** Build on `node:24.22.3-bookworm-slim` with `npm ci` and `npm run build`. `API_INTERNAL_URL` is a build argument because Next.js fixes rewrites when it builds. Final stage, same base: copy `.next/standalone`, `.next/static` and `public`, run as user `node`, `HOSTNAME=0.0.0.0`, `CMD ["node", "server.js"]`.
- [ ] **Step 3: Ignore files.** Both exclude `.env` and `.env.*`; the API also `bin`, the web also `node_modules` and `.next`.
- [ ] **Step 4: Compose.** `api` waits for a healthy `db`, uses `/api -healthcheck`, and publishes `127.0.0.1:8080`. `web` waits for a healthy `api` and publishes `127.0.0.1:3000`. `APP_ENV=development`.
- [ ] **Step 5: Run it.**

```bash
make up
curl -fsS http://localhost:3000/api/health
docker compose exec web id -un
make down
```

Expected: health JSON with `"database":"up"`, then `node`.

- [ ] **Step 6: Two copies (Review Focus 2).** With an empty volume, run `docker compose up -d --wait --scale api=2` with the API's published port removed by a temporary override file. Both become healthy. Delete the override.
- [ ] **Step 7: Commit** `build(repo): add docker images and the full local stack`

---

### Task 7: CI

**Files:**
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Produces: jobs `api`, `web`, `docker`, `secrets`. Ticket 02 adds the factory job after them.

- [ ] **Step 1: Write the workflow.** Runs on PRs to `main` and pushes to `main`. Top-level `permissions: contents: read`, `persist-credentials: false`, a time limit on every job. A new push cancels the older run of the same PR, except on branches starting with `agent/`.

| Job | Does |
|---|---|
| `api` | Postgres 16 service with a health check, `TEST_DATABASE_URL` set, golangci-lint 2.16.0, `go vet`, `go test -race`, commit hook test |
| `web` | Node 24, then the same steps as `make check-web` |
| `docker` | `docker compose up -d --build --wait`, then `curl` health through port 3000; prints logs on failure |
| `secrets` | gitleaks 8.30.1 over the full history, checksum `551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb` (linux x64) |

Actions are pinned to commits:

| Action | Commit | Version |
|---|---|---|
| `actions/checkout` | `3d3c42e5aac5ba805825da76410c181273ba90b1` | 7.0.1 |
| `actions/setup-go` | `d8cbb8045d7f43706b9177cceb36c1f91a6644d5` | 7.1.0 |
| `actions/setup-node` | `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce` | 7.2.0 |
| `golangci/golangci-lint-action` | `ba0d7d2ec06a0ea1cb5fa41b2e4a3ab91d21278a` | 9.3.0 |

- [ ] **Step 2: Check the file** with `actionlint`. Expected: no output.
- [ ] **Step 3: Commit** `ci(repo): check api, web, docker and secrets on every pr`
- [ ] **Step 4:** After the PR opens, all four jobs are green. If gitleaks finds something in old history, stop and tell the maintainer; do not add an ignore rule.

---

### Task 8: Make the documents true

**Files:**
- Create: `docs/standards.md`
- Modify: `CLAUDE.md`, `context/architecture.md`, `context/project-overview.md`, `context/progress-tracker.md`, `context/ui-context.md`, `docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md`
- Delete: `context/code-standards.md`

- [ ] **Step 1: Write `docs/standards.md`**, short, with these rules:
  - **Go:** one folder per feature, `internal/<feature>/`, with handler, service and repository. Handlers hold no SQL, repositories hold no rules. Errors are wrapped and compared with `errors.Is`. Every request path takes a `ctx`. SQL is always parameterised. Settings are read only in `internal/config`. Errors go out through `server.WriteError`.
  - **Existing code:** `internal/handler`, `internal/user` and `internal/refreshtoken` predate this layout. Ticket 03 moves them into `internal/auth` and becomes the worked example linked from here.
  - **Web:** strict TypeScript, no `any`; API calls only in one client module; all text in the message file; design tokens only; real buttons and labels, visible focus.
  - **Tests:** first, through HTTP against real Postgres. Only outside services are faked. A bug fix starts with a failing test. Cookies are tested with a real cookie jar.
  - **Security:** the rules of spec sections 6 and 7; nothing private in logs.
  - **PRs:** one ticket each; the text says what changed, why, how it was tested and what to read first.
- [ ] **Step 2: Apply spec section 12** to the `context/` files and the session design, each change marked "Changed 2026-12-22".
- [ ] **Step 3: Update `CLAUDE.md`:** real commands, the launch spec first in the reading list, `docs/standards.md` in place of the old file, and the "Superpowers and the factory" table from the spec.
- [ ] **Step 4: Remove private references** from `CLAUDE.md`, `context/` and the changed spec, and write "the maintainer" instead of personal wording. `progress-tracker.md` keeps only its four fields.
- [ ] **Step 5: Check.**

```bash
grep -rniE 'vault|obsidian|caddy|coach mode|zazencodes|code-standards' CLAUDE.md README.md context docs/standards.md
grep -rn '/auth/refresh' context docs/superpowers/specs/2026-07-09-web-write-auth-csrf-session-design.md
```

Expected: the first prints only "Changed 2026-12-22" notes. In the second, every line about the cookie path says `/api/auth`.

- [ ] **Step 6: Commit** `docs(repo): add standards and align the docs with the launch spec`, then open PR 2.

---

## Finished when

- `make check` passes on a fresh clone after `make db`, and all four CI jobs are green on `main`.
- `make up` serves the web app on port 3000, and `/api/health` works through it.
- Someone new can start the project from the README alone.
