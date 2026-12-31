# ThreadLink

## Read before implementing or making an architectural decision
1. `docs/superpowers/specs/2026-12-22-launch-design.md`: what is being built and in which order. If another document disagrees with it, it wins, except `docs/superpowers/specs/2026-12-27-group-spaces-and-saas-design.md`, which is newer: spaces for groups, routes and the look
2. `docs/standards.md`: how code, tests and pull requests look here
3. `context/architecture.md`: stack, system boundaries, invariants
4. `context/project-overview.md`: product definition and scope
5. `context/ui-context.md`: visual language and components
6. `context/progress-tracker.md`: where things stand

## Superpowers and the factory
Both stay, for different jobs:

| Work | Process |
|---|---|
| Deciding what to build, specs, design changes, investigating a hard problem | An interactive session with superpowers |
| Building a ticket labelled `ready-for-agent` | The factory. Agents follow `.github/factory/*.md` and `docs/standards.md`, not superpowers |
| Building a ticket labelled `ready-for-human` | A person, on a normal branch, with or without help |

How tickets are written and what happens after the label: `docs/issue-tracker.md`. The `issue` skill writes them.

Ask the maintainer before anything that is hard to undo or that others can see: pushing, merging, deploying, publishing.

## Commands

| Command | Does |
|---|---|
| `make dev` | Database, API and web app for development |
| `make check` | Every check CI runs. Needs `make db`. `make -j3 check` is faster |
| `make check-factory` | The commit hook, the factory's scripts and the workflows |
| `make db` | Only the database, on port 5434 |
| `make up`, `make down` | The Docker images as in production, and stop them. `make up-qa` starts them as the QA agent sees them |

One test: `cd apps/api && go test ./internal/server -run TestHealthOK`, or `cd apps/web && npx vitest run app/page.test.tsx`.

## This repo is public
No secrets, personal details, server details or private notes in code, docs, commits or pull requests.

## After each unit of work
Update the four fields of `context/progress-tracker.md`. If the work changes the architecture, scope or standards, update that document in the same pull request.
