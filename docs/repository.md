# Repository

## Name

**folio**, for the repository and the app. Chosen by Jainish.

- GitHub description: Local-first workspace for notes, tasks and drawings. Write alone or as a team, offline or online, and publish to a blog.
- Topics: `local-first`, `offline-first`, `crdt`, `yjs`, `collaborative-editing`, `websocket`, `typescript`, `postgresql`, `tiptap`, `web-push`

Folio is a common name on GitHub, so people will find this through your profile or a link rather than by searching. Trademarks and domains were not checked.

## Layout

```
apps/
  web/                 React app and service worker
    src/features/      home, notes, editor, tasks, reminders, drawing, teams, sharing, blog, settings
    src/design/        tokens, fonts, cover patterns, shared components
  server/
    src/api/           HTTP routes, one folder per subject
    src/sync/          sockets, rooms, message handling
    src/worker/        projections, compaction, reminders, cleanup
    src/blog/          renders and publishes posts
    src/main.ts        starts the API and sync
    src/worker-main.ts starts the worker
packages/
  document/            shape of a page, schema version, tasks, drawings to SVG
  protocol/            sync messages, HTTP types with zod
  sync-client/         local store, outbox, connection, status
  db/                  migrations, typed queries
tools/
  simulate/            50-client script
  server-bundle/       puts the server into files that run with plain Node
  vercel/              builds the online demo
e2e/                   Playwright tests
docs/                  this plan
infra/                 runs all of it on one server: images, Compose, Caddy, deploy, backup
compose.yaml           the database and the object store for development
```

**Why:**

- `document` is used by app, server, worker and simulator. One definition of a task or a drawing prevents four slightly different ones. It uses no React, browser or Node features.
- `sync-client` has no React either, so the simulator tests the real code.
- `features` in the web app import from packages and `design`, not from each other. The same rule holds between server folders. A dependency check in CI enforces it.

pnpm workspaces. No Turborepo or Nx, because the build is small.

## Stack

| Part | Choice | License |
| --- | --- | --- |
| Runtime | Node 24 | MIT |
| Web | React 19, Vite 8, TanStack Router, React Aria Components, CSS Modules | MIT, Apache 2.0 |
| Server | Fastify 5, `ws` 8, `zod` 4, `pino` | MIT |
| Database | Postgres 17, Kysely, `node-pg-migrate` with SQL files | PostgreSQL, MIT |
| Icons | Lucide | ISC |
| Images | `sharp`, `aws4fetch` for the object store | Apache 2.0, MIT |
| Push | `web-push` 4 | MPL 2.0, used unmodified |
| Tests | Vitest 5, Playwright, fast-check, axe | MIT, Apache 2.0, MPL 2.0 |

Exact versions go in the lockfile when work starts. TypeScript 7 is current; if a tool does not support it yet, we use the newest version it does support.

## Code rules

You asked for modular, maintainable and readable code. In practice:

- TypeScript strict, `noUncheckedIndexedAccess`, no `any`. Data from outside (HTTP, sockets, storage, environment) is checked with zod or a decoder at the edge, and typed after that.
- Logic such as "is this reminder late" is a plain function that takes its inputs, including the clock. Database, network and clock are passed in.
- One reason to change per module. Routes check input and role, then call a service. Services hold the rules. Only `db` contains SQL.
- Errors that can be expected are return values with a reason. Unexpected ones are thrown, logged once with context, and answered with a plain message.
- Names over comments. A comment says why, not what. No abstraction until there are two uses.
- Tests come with the change. Lint, format and types run before each commit.
- Small commits with a clear message, one pull request per weekly chunk. The pull request says what changed, how to try it, and what is missing.
- Logs never contain document text, tokens or invite links.

## Files for secrets

`.gitignore`

```
node_modules/
dist/
coverage/
playwright-report/
test-results/
.env
.env.*
!.env.example
*.pem
*.key
.DS_Store
```

`.env.example`, every value a placeholder

```
NODE_ENV=development
APP_ORIGIN=http://localhost:8080
DATABASE_URL=postgres://app:change-me@localhost:5432/app
REDIS_URL=

# openssl rand -base64 32
AUTH_SECRET=

# console.cloud.google.com and github.com/settings/developers, both free
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=

# Fixed test users. The server will not start with this and NODE_ENV=production.
DEV_SIGN_IN=true
DEV_SIGN_IN_PASSWORD=

# pnpm push:keys
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=mailto:you@example.com

S3_ENDPOINT=http://localhost:8333
S3_BUCKET=folio
S3_ACCESS_KEY=folio
S3_SECRET_KEY=folio-local-only
```

The server checks these at start and names what is missing. A secret scan runs in CI and before each commit.
