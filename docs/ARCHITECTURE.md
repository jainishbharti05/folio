# Architecture

## Components

```mermaid
flowchart LR
  subgraph Device
    UI[React app]
    Doc[Yjs documents in memory]
    IDB[(IndexedDB)]
    SW[Service worker]
    UI <--> Doc
    Doc <--> IDB
    SW -.caches the app, shows push.- UI
  end
  subgraph Docker Compose
    S[server: HTTP API and WebSocket sync]
    W[worker: projections, compaction, reminders, cleanup]
    PG[(Postgres)]
    R[(Redis, only with two servers)]
    O[(Object store, S3 API)]
  end
  UI -- HTTP: page list, images, sharing --> S
  Doc <-- WebSocket: edits, presence --> S
  S <--> PG
  S <-.-> R
  S <--> O
  W <--> PG
  W --> O
  W -- Web Push --> P[Browser push service]
  P --> SW
  V[Reader] -- GET /p/... --> S
```

| Component | Job | Does not do |
| --- | --- | --- |
| Web app | Renders pages, applies edits locally, stores them, syncs in the background | Decide who may do what |
| Service worker | Makes the app open offline, receives push messages | Sync documents |
| `server` | Sign-in, HTTP API, sync rooms, role checks, public posts | Scheduled work |
| `worker` | Rebuilds task and title rows, compacts, sends reminders, cleans up images and notes deleted 30 days ago | Accept user requests |
| Postgres | The record of truth for everything except image files and post HTML | |
| Redis | Passes edits and presence between server instances quickly | Hold anything that cannot be lost |
| Object store | Images, published HTML | |

`server` and `worker` are two processes built from one codebase. The split matters because compaction and image work use CPU, and must not delay keystrokes. The online demo has no processes that keep running, so there the same code runs in functions: [ADR 26](adr/0026-demo-on-vercel.md).

**Three kinds of data, three rules:**

1. **Document content** (text, tasks, drawings) is a CRDT. Any device can change it offline and merge later.
2. **The page list** (create, move, delete) is a queue of commands. The server applies them in arrival order. A CRDT tree would need its own rules to break loops ([ADR 9](adr/0009-page-list-commands.md)).
3. **Teams, sharing, invites and publishing** need the server and are unavailable offline. The UI says so.

## Path of an edit

```mermaid
sequenceDiagram
  participant A as Asha's browser
  participant DB1 as IndexedDB
  participant S as Server room
  participant PG as Postgres
  participant B as Ben's browser
  A->>A: keystroke changes the Yjs document and the screen
  A->>DB1: write update and raise localSeq, one transaction
  Note over A: "Saved on this device"
  A->>S: UPDATE(page, seq, bytes), batched for up to 50 ms
  S->>S: check role, size, that it decodes
  S->>PG: insert into page_updates and page_changes
  PG-->>S: committed
  S->>S: apply to the room document
  S-->>A: ACK(seq)
  Note over A: "Synced" once ackedSeq equals localSeq
  S-->>B: UPDATE
  B->>B: apply, render, store
```

- Typing never waits for any step below the first.
- The server acknowledges only after Postgres commits. "Synced" therefore means the edit survives a server crash.
- If the socket is down, everything up to "Saved on this device" is the same. The rest runs on reconnect.
- With two server instances, the server also publishes the update to Redis after the commit. See [sync-protocol.md](sync-protocol.md#two-server-instances).

## Path of a reminder

```mermaid
sequenceDiagram
  participant D as Device
  participant S as Server
  participant PG as Postgres
  participant W as Worker
  participant P as Push service
  D->>D: set due date offline, stored in the document
  D->>S: reconnect, UPDATE
  S->>PG: update + page_changes row
  W->>PG: read the change, rebuild tasks, upsert the reminder
  Note over W,PG: fire_at passed while offline? Under 24 h: send now, marked late
  W->>PG: at fire_at, claim with SKIP LOCKED, create one delivery per device
  W->>P: send each delivery
  P-->>D: service worker shows the notification
  W->>PG: mark sent
```

The server never learns about a reminder through a special message. A due date is document content, so if the document has synced, the reminder exists. See [reminders.md](reminders.md).

## Path of a published page

```mermaid
sequenceDiagram
  participant O as Owner
  participant S as Server
  participant PG as Postgres
  participant OS as Object store
  participant R as Reader
  O->>O: wait until every edit of the note is confirmed
  O->>S: publish (page, slug)
  S->>S: owner?
  S->>PG: load document
  S->>S: render HTML, turn drawings into SVG
  S->>PG: add a revision, not readable yet
  S->>OS: write HTML and copies of the images under it
  S->>PG: point the post at the new revision
  R->>S: GET /p/slug-publicid
  S->>PG: current revision?
  S->>OS: read HTML
  S-->>R: static HTML, no JavaScript
```

Readers never touch the live document. See [publishing.md](publishing.md).

## What runs where

| Compose service | Always | With `--profile scale` |
| --- | --- | --- |
| `proxy` (Caddy): one origin for app, API and WebSocket | yes | balances two servers |
| `server` | one | two |
| `worker` | one | two, to prove reminders do not double |
| `postgres`, `objects` | yes | yes |
| `redis` | no | yes |

This is the setup for the last phase. Until then `postgres` and `redis` run in Compose, and the servers run with `pnpm dev` and `pnpm dev:second`.

One origin means the session cookie works for HTTP and WebSocket with no cross-site rules.
