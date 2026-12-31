# ThreadLink

A shared place for the links a group sends each other: a couple, a family, friends, a team. Each link keeps the reason it was sent, so everybody can find it again instead of losing it in a chat.

Status: in development. What is planned is in [the launch design](docs/superpowers/specs/2026-12-22-launch-design.md), changed by [group spaces and the new design](docs/superpowers/specs/2026-12-27-group-spaces-and-saas-design.md).

## Run it

You need Go 1.26, Node 24, Docker with Compose, and [golangci-lint](https://golangci-lint.run) 2.16.

```bash
git config core.hooksPath .githooks   # once per clone
make dev                              # database, API and web app
```

Open http://localhost:3000. Ctrl+C stops the API and the web app; `make down` stops the database.

| Command | Does |
|---|---|
| `make dev` | Runs everything for development |
| `make check` | Runs every check CI runs. `make -j3 check` is faster. Needs `make db` |
| `make db` | Starts only the database |
| `make up`, `make down` | Runs the Docker images as in production, and stops them |

If a port is taken: `make dev API_PORT=8081 WEB_PORT=3001`. The database uses port 5434 (`DB_PORT`).

## Where things are

| Path | What |
|---|---|
| `apps/web` | Web app: Next.js |
| `apps/api` | API: Go. Database changes are in `apps/api/migrations` |
| `context`, `docs` | Decisions, designs and code standards |

To run it on a server, see [docs/deploy.md](docs/deploy.md). The settings are in [docs/settings.md](docs/settings.md).

The web app sends `/api/*` to the API with the `/api` prefix removed.
