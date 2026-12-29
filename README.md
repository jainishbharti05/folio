# Folio

A local-first workspace for notes, tasks and drawings. Edits save on your device first and sync when there is a connection.

**Status:** phase 1 of 4, in progress. The database schema and project tooling are here. The app is not usable yet.

## Run it

You need Node 24, pnpm and Docker.

```sh
corepack enable
pnpm install
cp .env.example .env
docker compose up -d --wait
pnpm db:migrate
```

## Check it

```sh
pnpm check   # formatting, lint, module boundaries, types and tests
```

The tests use the Postgres from Docker Compose and create their own temporary databases.

## Layout

| Folder        | Contents                                          |
| ------------- | ------------------------------------------------- |
| `packages/db` | Migrations and every SQL query                    |
| `docs`        | Architecture, decisions, design and the work plan |

Start with [docs/README.md](docs/README.md), or go straight to the [architecture](docs/ARCHITECTURE.md), the [decision records](docs/adr/README.md) or the [work plan](docs/work-plan.md).

## License

[MIT](LICENSE)
