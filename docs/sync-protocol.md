# Sync protocol

One WebSocket per tab carries every open page. Messages are binary, written with `lib0`. Document payloads are plain Yjs updates and state vectors, and presence uses the awareness encoding of `y-protocols`. The envelope around them is ours (`packages/protocol/src/sync-messages.ts`), because the standard protocol has no page id, acknowledgement, refusal or schema version.

## Messages

| From client | Fields | Meaning |
| --- | --- | --- |
| `HELLO` | protocol version, app schema version | First message |
| `OPEN` | page, mode (`live` or `once`), state vector | Join a room, or fetch changes once |
| `UPDATE` | page, seq, Yjs update | An edit |
| `PRESENCE` | page, cursor or selection | What this tab points at |
| `CLOSE` | page | Leave the room |

| From server | Fields | Meaning |
| --- | --- | --- |
| `WELCOME` | | Connection accepted |
| `STATE` | page, role, server state vector, missing changes | Answer to `OPEN` |
| `UPDATE` | page, Yjs update | Someone else's edit |
| `ACK` | page, seq | Everything up to `seq` is committed in Postgres |
| `REJECT` | page, seq, reason | Refused. Reasons: `role`, `too-large`, `invalid`, `schema` |
| `ROLE` | page, role or none | Access changed. Also the answer to `OPEN` without access, which looks the same for a page that doesn't exist |
| `LIST_CHANGED` | | The page list changed, fetch it again |
| `PRESENCE` | page, states | What changed among the people here, combined per room |
| `UPDATE_REQUIRED` | page or whole app | This app version cannot open it |

## Connecting

1. The browser sends its session cookie with the upgrade request. The server checks the session and the `Origin` header, and answers 401 or 403 before upgrading if either is wrong.
2. The client sends `HELLO`. An unsupported protocol version gets `UPDATE_REQUIRED`.
3. For each open page, the client sends `OPEN`. The server checks access and schema version, then answers `STATE`.
4. The server closes the socket when the session expires or is revoked. It checks open sessions and roles every 30 seconds, and roles also right after a change.

The brief says "token checked at the handshake". I use the `HttpOnly` session cookie as that token. Browsers cannot set headers on a WebSocket, and a token in the URL ends up in logs.

## Catching up after being offline

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>C: load the page from IndexedDB, show it
  C->>S: OPEN(page, my state vector)
  S-->>C: STATE(role, server state vector, changes I am missing)
  C->>C: apply, store
  alt there are updates marked unsent
    C->>S: UPDATE(seq, those updates merged)
    S-->>C: ACK(seq)
    C->>C: remove the marks
  end
```

- The state vector alone cannot answer "do I have unsent changes?", because it does not cover deletions. So every stored update carries a mark until the server confirms it.
- One update per page is on its way at a time. Edits made meanwhile are merged into the next one, so a slow connection sends fewer, larger messages.
- Each tab has its own connection and sends the edits made in it. Marks left by a closed tab are sent by the next one that catches up.
- If an edit gets no answer for 15 s, the client treats the connection as dead and starts over.
- Sending the same update twice is safe, so a lost `ACK` only costs a repeat.
- Reconnect waits 1 s, doubling to 30 s with random spread. It retries at once when the browser reports it is online or the tab gets focus.

**Pages that are not open.** Every page you can open, from your own notes, teams and shared notes, is stored on the device. On connect, on focus and every 60 s, the client asks for a list of head tags (snapshot generation, number of updates, highest id). It fetches pages whose tag changed with `OPEN(once)`. The server answers from Postgres without creating a room, so 500 stored pages do not mean 500 documents in server memory.

**A page that is gone.** If a page on this device is no longer in the list, the client asks once more and then removes it. If it had unsent edits, the whole copy is put aside in the store `refused`, and the app asks what to do with it: save it as a note of one's own, or discard it. The question stays until it is answered, also after closing the app ([ADR 20](adr/0020-refused-edits-are-put-aside.md)).

**A page that this person may only read now.** When the list says so and there are unsent edits, the client first sends them, because the server may have taken them already and only the answer was lost. What is refused is put aside in the same way. The page starts over without content, and the client fetches it again.

## Rooms

A room is one page's Yjs document in memory on one server, plus its connections.

- **Open:** the first connection loads snapshot and updates in one `REPEATABLE READ` transaction. Others wait for the same load.
- **Edit:** decode, check role, commit, apply, acknowledge, broadcast. Updates that arrive within 20 ms share one transaction, and go out as one message to each member.
- **Close:** 30 s after the last connection leaves. Nothing needs saving, because every update is already committed.

**Limits:** 10 MB per update, because everything a device wrote offline is one update, 20 MB per document, 100 messages a second per connection. A connection with more than 8 MB waiting to be sent is closed and catches up when it reconnects.

## The page list

Creating, moving, deleting and restoring pages are not edits of a document, so they go over HTTP.

- `GET /api/pages` answers every page this person can open, with their role and a head tag per page. It also answers the workspaces they are in with the names of the members, so tasks can be assigned offline.
- `POST /api/page-commands` takes one change. The device makes the command's id and keeps the command until it has an answer. A repeated id is applied once.
- A refusal (`no-access`, `id-taken`, `would-loop`) is final, so the device takes the change back and says so.
- Moving a page to another workspace is not such a command. It needs a connection, because it changes who can open the page ([ADR 21](adr/0021-moving-a-note-between-workspaces.md)).
- The title, preview and cover in the list are copied from the document about a second after an edit. Then everyone with access gets `LIST_CHANGED`.

## Compaction

Runs in the worker when a page has 200 or more updates, or its oldest update is over 10 minutes old and there are at least 20.

In one transaction:

1. Take the page's advisory lock, `pg_advisory_xact_lock`.
2. Read the snapshot and all visible updates. **Remember the ids read.**
3. Merge them into a new Yjs document and encode it. Yjs drops deleted text here.
4. Load the result into a second document and compare it with the first. If they differ, stop and raise an alert.
5. Replace the snapshot and raise `generation`.
6. Delete **only the remembered ids**.

**What if it runs while people are editing?** Nothing visible happens.

| At the same time | Result |
| --- | --- |
| A live room | Unaffected. It uses its document in memory. |
| An edit commits during the merge | Its id was not read, so it is not deleted. The next run includes it. |
| A room loads | It sees the database before or after the compaction, never between. |
| A second worker compacts the same page | It waits for the lock, then finds nothing to do. |
| A client returns after a month | Catch-up compares state vectors, not log positions, so deleted log rows do not matter. |

The obvious version, `DELETE WHERE id <= highest_read`, loses edits. I reproduced it on Postgres 16.

**Cost:** history between snapshots is gone. That matches the brief, which cuts version history.

## Two server instances

Redis is the fast path. Postgres is the truth.

- After a commit, the server publishes the update and its row id to the channel `page:<id>`. Other servers with that room apply it and pass it on. Presence uses the same channel and is never stored.
- Redis pub/sub does not redeliver. If a server misses a message, its users would silently see an old page. So every 10 s, and after any Redis reconnect, a server with an active room compares the ids it has applied with the rows in Postgres. It applies missing rows, or the snapshot if `generation` changed.
- A server that gets its connection back also tells the others, because they may have missed what it stored meanwhile.
- If Redis is down, edits still arrive, at most about 10 s late. People on the other server disappear after 25 s without news of them.
- The channel `lists` says that a page was made, moved, renamed or shared, so the other server refreshes the lists of its own people.
- With one server, `REDIS_URL` is empty and nothing is published.

Sticky routing stays out. With 50 people on one page over two servers, each server used 19% of one core, against 24% for a single one.

## Schema versions

- The app has a number, `SCHEMA_VERSION`. Each page row has the version it needs.
- **Before binding the editor**, the client compares them. If the page needs a newer app, it shows the update-required screen, including offline.
- The server makes the same check on `OPEN` and `UPDATE`.
- Tiptap's `enableContentCheck` is on as a second guard. If it fires, the page is closed and shown as update-required.
- Adding an optional field needs no new version. A new block type does.
- Edits made offline by an old app are kept. After the app updates, it sends them. If a version ever changes existing content, the worker runs the change once and it must be safe to repeat.

## Presence

- Sent only while a page is open. Cursors are limited to 20 a second, and the server combines all changes in a room into one message every 50 ms.
- The server sets the name and user id, and keeps only the fields it knows. A client cannot pose as someone else. The colour comes from the user id, so every device picks the same one.
- A tab that speaks for the first time gets everyone who is here already.
- Someone is here while they can see the page. A hidden tab says that it left.
- Never stored. A state disappears when its connection closes, or 30 s after its last message.
