# Code standards

Short on purpose. Linters check the rest (`.golangci.yml`, ESLint). What to build is in the [launch design](superpowers/specs/2026-12-22-launch-design.md); system rules are in [architecture](../context/architecture.md).

## Go

- One folder per feature: `internal/<feature>/` with a handler, a service and a repository.
  - **Handler:** reads the request, calls the service, writes the response. No SQL.
  - **Service:** the rules.
  - **Repository:** SQL only. No rules.
- Wrap errors with what was being done: `fmt.Errorf("create space: %w", err)`. Compare with `errors.Is`, never `==`.
- Everything on a request path takes a `ctx` first and passes it on.
- SQL is always parameterised. Never build it from strings.
- Settings are read only in `internal/config`.
- Errors reach the client only through `server.WriteError`: a code for programs, a sentence for people. Details go to the log.
- Migrations are numbered files in `apps/api/migrations`. Never edit a merged one; add the next number. They only add things; removing a column happens in a later release.

`internal/handler`, `internal/user` and `internal/refreshtoken` are older than this layout. Ticket 03 moves them into `internal/auth`, which then becomes the example to copy.

## Web

- Strict TypeScript, no `any`.
- API calls go through one client module, never `fetch` in a component.
- All text people see is in the message file.
- Colours, type and spacing come from the design tokens. See [UI context](../context/ui-context.md).
- Real `<button>`, `<a>` and `<label>` elements, and a visible focus ring.
- The installed Next.js may be newer than you remember. Its own docs are in `apps/web/node_modules/next/dist/docs/`.

## Tests

- Write the test first and watch it fail. A bug fix starts with a test that shows the bug.
- Test the API through HTTP against a real Postgres: `testdb.New(t)` gives each test its own database. Database tests never skip.
- Fake only services outside this repo, such as Google.
- Test cookies with a real cookie jar and the paths the browser sees, `/api/...`.

## Security

- Every route that touches a space goes through the one shared membership check. A person outside the space gets the same 404 as for a space that does not exist.
- Every request to an address that came from a user goes through the one safe HTTP client.
- Logs never hold tokens, notes, full URLs or full email addresses.
- This repo is public. No secrets, personal details or server details in code, docs, commits or pull requests.

The full rules are in sections 6 and 7 of the launch design.

## Commits and pull requests

- Conventional Commits, checked by `.githooks/commit-msg`. No `Co-Authored-By` lines.
- One ticket per pull request. The text says what changed, why, how it was tested, and what to read first.
- `make check` passes before you push.
