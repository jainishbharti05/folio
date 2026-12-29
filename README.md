# Folio

A local-first workspace for notes, tasks and drawings. Edits save on your device first and sync when there is a connection.

**Status:** phase 1 of 4, in progress. You can write, format, nest, move and delete notes with or without a connection, and they sync between your devices. Opening the app itself still needs a connection. Sharing with other people comes in phase 4.

## Run it

You need Node 24, pnpm and Docker.

```sh
corepack enable
pnpm install
cp .env.example .env   # then set AUTH_SECRET
docker compose up -d --wait
pnpm db:migrate
pnpm dev
```

Open http://localhost:8080 and continue as Asha or Ben, two test accounts that need no setup.

## Check it

```sh
pnpm check   # formatting, lint, module boundaries, types and tests
pnpm --filter @folio/e2e exec playwright install chromium webkit   # once
pnpm e2e     # the app in real browsers
```

The tests use the Postgres from Docker Compose and create their own temporary databases.

## Layout

| Folder                 | Contents                                                                    |
| ---------------------- | --------------------------------------------------------------------------- |
| `apps/web`             | The app                                                                     |
| `apps/server`          | HTTP API, sign-in and the sync server                                       |
| `packages/protocol`    | Messages shared by the app and the server                                   |
| `packages/document`    | What a page is: title, text, cover, schema version                          |
| `packages/sync-client` | Notes on the device, and the engine that keeps them in step with the server |
| `packages/db`          | Migrations and every SQL query                                              |
| `tools/simulate`       | Several devices without a screen, against the real server                   |
| `e2e`                  | Browser tests                                                               |
| `docs`                 | Architecture, decisions, design and the work plan                           |

Start with [docs/README.md](docs/README.md), or go straight to the [architecture](docs/ARCHITECTURE.md), the [decision records](docs/adr/README.md) or the [work plan](docs/work-plan.md).

## License

[MIT](LICENSE)
