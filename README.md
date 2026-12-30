# Folio

A local-first workspace for notes, tasks and drawings. Edits save on your device first and sync when there is a connection.

**Status:** all four phases are built. It runs on your own computer, and as a small demo on Vercel. You can write, format, nest, move and delete notes with or without a connection, and they sync between your devices. The app opens offline too, once it has been opened with a connection. Notes can hold images and drawings, and a drawing can be a page of its own. Tasks live inside notes, with due dates and reminders that reach your devices while the app is closed. You can share a note with people, for reading or for editing, and make a link that anyone can read it with. A team has its own notes and tasks, which can be assigned to the people in it. A note can be published to a blog as a page that anyone can read, and it stays the same until you republish.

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

### Add an image

Paste it, drop it, or type `/image`. It shows at once, also offline, and uploads when there is a connection. The server keeps a new version without the camera and location data, in the object store that `docker compose` starts.

If you set up `.env` before images existed, copy the four `S3_` lines from `.env.example` into it. Without them, images stay on the device that added them.

### Work on a note as two people

As Asha, open a note and press **Share**. Type `ben@example.com`, choose it, then **Can edit**, and press **Share**. In a second browser or a private window, continue as Ben, and the note is under Shared with me. Open it in both windows, side by side, and each sees the other's cursor. The same works for a drawing: move a shape in one window and watch it move in the other.

### Let anyone read a note

Press **Share**, then **Create link** under "Anyone with the link". Open the address in a private window: the note is there without signing in. Edit the note and reload, and the change shows. **Turn off** ends the link at once.

### Sign in with Google and GitHub

Set up either or both. Each gives an id and a secret, which go in `.env`. Port 8080 is `pnpm dev`, and 8081 is `pnpm preview`.

**Google**, at [console.cloud.google.com/auth](https://console.cloud.google.com/auth/overview):

1. Create a project named Folio, press **Get started**, and choose **External** as the audience.
2. Under **Clients**, create a client of the type **Web application** with these two redirect URIs:
   - `http://localhost:8080/api/auth/callback/google`
   - `http://localhost:8081/api/auth/callback/google`
3. Copy the id to `GOOGLE_CLIENT_ID` and the secret to `GOOGLE_CLIENT_SECRET`.

**GitHub**, at [github.com/settings/developers](https://github.com/settings/developers):

1. Under **OAuth Apps**, press **New OAuth App**. The homepage is `http://localhost:8080`.
2. Add both callback URLs, and leave wildcard matching off:
   - `http://localhost:8080/api/auth/callback/github`
   - `http://localhost:8081/api/auth/callback/github`
3. Press **Register application**, then **Generate a new client secret**. Copy the two values to `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

Start `pnpm dev` again, and the sign-in screen has the two buttons. Google and GitHub lead to one account if both have the same verified email address, and to two accounts if not. Asha and Ben stay until you set `DEV_SIGN_IN=false`, and their notes stay theirs.

An address that changes, like the tunnel for the iPhone, isn't registered at either of them, so use Asha or Ben there.

### Get suggestions from Google contacts

Without this, Share suggests people from your teams and notes, and takes any whole email address. To search your Google contacts too, all of it free:

1. Set up sign-in with Google, with the steps above.
2. In the same Google project, enable the **People API**.
3. Under Google Auth Platform, **Data Access**, add the scopes `contacts.readonly` and `contacts.other.readonly`.
4. Under **Audience**, add your own Google address as a test user.
5. Sign in to Folio with Google, open **Share**, and press **Connect Google contacts**.

While the Google project is in testing, Google ends this permission after seven days. The button then comes back.

### Work as a team

Press **New team** in the sidebar, press **Invite and change roles** to add Ben, and write a note in the team. Type `[]` for a task and assign it to Ben. Remove Ben again, and the team's notes disappear from Ben's browser at once.

### Write a post, or publish a note

Open **Blog** and press **New post**. Write, then press **Publish** at the top. Anyone with the address can read it, without an account. Notes can be published too:

Open the note's menu and choose **Publish to blog**. The dialog shows the address and a preview. Edit the note afterwards and reload the post: it hasn't changed. Open **Blog** and press **Republish**, and it has. The page works with JavaScript off.

Publishing needs the object store, like images do.

### See the server refuse an edit

The app hides its tools from someone who can only view a note. This sends an edit as Ben without the app. Share a note with Ben as **Can view** first:

```sh
pnpm force-edit http://localhost:8080/notes/the-id-of-the-note
```

It prints that the server refused it. Make Ben an editor in the Share dialog and run it again, and the paragraph appears in the note.

### Run two servers

Two servers on one database pass edits to each other through Redis. You need this only to see it work.

```sh
docker compose --profile scale up -d --wait
export REDIS_URL=redis://localhost:6379
pnpm dev          # http://localhost:8080
pnpm dev:second   # in another terminal, with the same export: http://localhost:8082
```

Open the same note at both addresses and type. Now run `docker compose stop redis`: edits still arrive, at most 10 seconds later. After `docker compose start redis` they are instant again.

### See it open offline

`pnpm dev` loads the app from the server every time. To see it open without a connection, stop `pnpm dev` and run the built app:

```sh
pnpm preview
```

Open http://localhost:8081, write something, then stop `pnpm preview` and reload the page. It has a port of its own, so the copy that stays in your browser never gets in the way of `pnpm dev`.

### Get reminders

Reminders use Web Push, which is free and needs no account. Make a pair of keys once and put them in `.env`, with an address where a push service could reach you:

```sh
pnpm --filter @folio/server exec web-push generate-vapid-keys
```

Then run `pnpm preview`, open **Reminders** and turn on notifications. `pnpm dev` has no service worker, so reminders work only in the built app.

**On an iPhone,** the app needs an HTTPS address and a place on the Home Screen. A Cloudflare quick tunnel gives a temporary address without an account:

1. Set `DEV_SIGN_IN_PASSWORD` in `.env` to 12 characters or more. Anyone who has the address can reach the sign-in screen.
2. Run `cloudflared tunnel --url http://localhost:8081` and leave it open. It prints an address.
3. In another window, run `APP_ORIGIN=https://the-address.trycloudflare.com pnpm preview`.
4. Open the address in Safari, tap Share, then Add to Home Screen. Open Folio from there, sign in and turn on notifications.

Stop both commands when you are done. The address changes each time.

## Put it online

The demo runs on free plans: Vercel for the app, the server and images, [Neon](https://neon.com) for Postgres and [Upstash](https://upstash.com) for Redis. [ADR 26](docs/adr/0026-demo-on-vercel.md) says how, and what the limits are.

1. Create a Vercel project from this repository. `vercel.json` has the build settings.
2. Under Storage, add a private Blob store, Neon and Upstash for Redis, and connect each to the project. They set `BLOB_READ_WRITE_TOKEN`, `DATABASE_URL` and `REDIS_URL`.
3. Add `APP_ORIGIN` (the address of the site), a new `AUTH_SECRET`, the ids and secrets for Google and GitHub, and the three `VAPID_` values, for Production only. Leave `DEV_SIGN_IN` out: the server refuses to start with it.
4. Add the site's two callback addresses at Google and GitHub, as under "Sign in with Google and GitHub".

Every merge to `main` then builds, applies new migrations and goes live. `pnpm build:vercel` makes the same build on your computer, in `.vercel/output`.

To start the site with what is on your computer, put `LIVE_DATABASE_URL` (Neon's address without `-pooler`), `LIVE_BLOB_TOKEN` (the value of `BLOB_READ_WRITE_TOKEN`) and `LIVE_ORIGIN` (the address of the site) in `.env.live`, which git ignores. `pnpm copy-to-live` shows what would be copied. `pnpm copy-to-live --replace` does it, and **deletes everything that is on the site**. Everyone has to sign in there again.

## Check it

```sh
pnpm check   # formatting, lint, module boundaries, types and tests
pnpm --filter @folio/e2e exec playwright install chromium webkit   # once
pnpm e2e     # the app in real browsers
pnpm sim     # 50 devices on one page
pnpm sim --servers 2 --redis-outage 15   # the same on two servers, a while without Redis
```

The tests use Postgres, Redis and the object store from Docker Compose (`docker compose --profile scale up -d --wait`) and create their own temporary databases.

## Does it hold up?

`pnpm sim` starts 50 devices without a screen. Each has its own storage and connection, and runs the same sync code as the app. For a minute they all type into one page, and 10 of them keep losing their connection.

| 50 people, one page, 60 seconds                  | Measured | Target |
| ------------------------------------------------ | -------- | ------ |
| Edits lost, of about 11,000                      | 0        | 0      |
| All 50 devices and the database equal at the end | yes      | yes    |
| Edit to every connected device, median           | 24 ms    |        |
| Edit to every connected device, 95th percentile  | 73 ms    | 250 ms |
| All equal after the last edit or reconnect       | 323 ms   | 2 s    |
| Server CPU, share of one core                    | 12%      |        |

With two servers, the 95th percentile is 94 ms and nothing is lost either. With Redis gone for 15 seconds of the run, the slowest edit takes 9.4 seconds to reach everyone, and still none is lost.

`pnpm sim --storage` types a 5,000-word page, one stored edit per keystroke, and compacts it.

| One page of 5,000 words            | Before | After |
| ---------------------------------- | ------ | ----- |
| Rows in Postgres                   | 32,994 | 1     |
| Size of the edits                  | 679 KB | 65 KB |
| Loading the page from the database | 81 ms  | 4 ms  |
| Opening it on a new device         | 270 ms | 90 ms |

A published post of 5,000 words is 68 KB, or 17 KB compressed. The server needs 11 ms to publish it and 2.5 ms to answer a reader.

Measured on 30 December 2026 on a cloud machine with 4 cores (Xeon, 2.3 GHz). The server, Postgres and all 50 devices share it, and there is no real network in between, so expect more delay over the internet. [How it is measured](docs/testing.md#the-50-client-script).

## What it gives up

- **A server can't erase a device that stays offline.** Someone who is removed from a team loses its notes when their browser next connects. Until then, what they had is still on their disk, and they could have copied it anyway.
- **Edits that were made offline can be refused.** If you lost the right to edit meanwhile, Folio offers your edits as a note of your own. It never mixes them in silently, and never drops them.
- **Two people who change the same due date offline have to choose.** Text merges by itself. A date can't, so both are kept and shown.
- **No version history.** Compaction merges old edits for good, which keeps a page 10 times smaller.
- **A reminder can arrive twice.** If a worker stops between sending and noting it down, it is sent again. The other choice is one that never arrives. The browser shows a repeat in place of the first.
- **Sharing, teams and publishing need a connection.** They decide who can see something, so the server answers first.
- **A post doesn't follow its note.** That keeps drafts private, and you can forget to republish. The app shows which posts are behind.
- **Notes are not encrypted end to end.** The server reads them for reminders, posts and lists.

The [decision records](docs/adr/README.md) have the alternatives for each.

## Layout

| Folder                 | Contents                                                                    |
| ---------------------- | --------------------------------------------------------------------------- |
| `apps/web`             | The app                                                                     |
| `apps/server`          | HTTP API, sign-in and the sync server                                       |
| `packages/protocol`    | Messages shared by the app and the server                                   |
| `packages/document`    | What a page is: title, text, drawings, cover, schema version                |
| `packages/sync-client` | Notes on the device, and the engine that keeps them in step with the server |
| `packages/db`          | Migrations and every SQL query                                              |
| `tools/simulate`       | Devices without a screen against the real server, and `pnpm sim`            |
| `e2e`                  | Browser tests                                                               |
| `docs`                 | Architecture, decisions, design and the work plan                           |

Start with [docs/README.md](docs/README.md), or go straight to the [architecture](docs/ARCHITECTURE.md), the [decision records](docs/adr/README.md) or the [work plan](docs/work-plan.md).

## License

[MIT](LICENSE)
