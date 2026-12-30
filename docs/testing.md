# Testing plan

Written before the code they test where behavior is clear, which is most of the sync, permission and reminder logic.

| Level | Tool | Covers |
| --- | --- | --- |
| Unit | Vitest | Document model, sync state machine, message encoding, due date and time zone rules, drawing geometry |
| Property | Vitest with fast-check | Random edits in random order with drops and repeats always converge |
| Integration | Vitest, real Postgres, Redis and object store in Docker | Server rooms, compaction, scheduler, permissions |
| Browser | Playwright, Chromium and WebKit | The acceptance checks, offline, two browsers, push display, axe |
| Load | `pnpm sim` | 50 clients |

Postgres is never mocked. The bugs worth finding are in transactions and locks.

## Convergence

"Same state" means the same content **and** nothing pending: compare the document as JSON, the state vectors, and the bytes of a canonical re-encoding. State vectors alone are not enough, because they miss deletions.

- **Property test:** three devices with the real sync code against the real server. Random typing, ticking, lost connections and server restarts. Afterwards all devices and the database are equal. A failure prints the shortest list of steps that still fails.
- **Compaction race:** edits run while compaction runs in a loop. Nothing is lost. The test includes a transaction held open with a lower id, the case that broke the simple version.
- **Images between devices:** added offline, uploaded later, shown on a second device from a real object store. The stored file has no location data.
- **Two servers:** Redis is cut off and comes back during edits, and the page is compacted meanwhile. Edits, lists and who is here cross over.

## Offline

Playwright's offline switch and a server stop, because they fail differently.

1. Two browsers edit one page. One goes offline, both edit, it reloads **while offline**, edits again, reconnects. Both equal, nothing lost.
2. The tab is killed right after typing. The text is there on return and syncs.
3. Two offline people change the same due date. Both see both dates, choose one, both agree.
4. An old app version opens a newer page: update screen, document bytes unchanged.
5. Storage full, simulated: "Not saved" appears and nothing says "Saved".

## Permissions

- A table of every role against every HTTP route and message, checked against a real server. A new route without an entry fails the test.
- Raw WebSocket client as a viewer sends edits: refused, no row in Postgres, nothing sent to others.
- Demoted during a session: the next edit is refused. Removed: the page closes.
- Expired, revoked and wrong invite tokens. A public link that was turned off, and an address nobody verified. Session revoked while connected.
- Every image address with every role.
- Team role and note role together: the stronger wins, for every pair.
- Removed from a team during a session: all its notes close, except those shared with you directly.
- The last owner cannot leave, even when two owners leave at the same moment.

## Posts

- Published, the note edited, the post read again: the same bytes. Republished: the new text. In a browser, the reader has JavaScript off.
- Scripts, event handlers, unsafe addresses and unknown blocks in a document: none reaches the page.
- A file is missing halfway through publishing: readers keep the old version.
- The note is deleted while it is being published: the post stays unpublished.
- Unpublished: the page answers 410, its images 404, and the files are gone from the store.

## Reminders

Tests choose due dates around the present moment, so they do not wait, and "now" is always the clock of the database.

- Two workers, 1,000 due reminders, two devices: 2,000 deliveries, one attempt each.
- A worker killed between sending and marking: sent twice with the same tag.
- Set offline, synced before, just after, and two days after the due time.
- Zones with daylight saving changes, and days without a time.
- A fake push service returns 201, 410, 429 and nothing.
- By hand once a phase: a real push on Chrome and Firefox, and on an iPhone if you have one.

## The 50-client script

`pnpm sim --clients 50 --seconds 60 --offline 0.2`

1. Starts the server in its own process and 50 clients in 4 worker threads. The clients use the real sync code, with a stand-in for IndexedDB that keeps everything in memory. Compaction runs beside them, as the worker does.
2. Each client types about 4 characters a second into one page, with some deletions, bold text and ticked tasks. 20% of them go offline again and again, for 2 to 8 seconds.
3. An edit is known by its Yjs author and clock. Every client notes when it has each edit **stored and shown**. Deletions have no clock, so each client ends with a letter: having that letter proves that everything before it arrived too.
4. All stop, and the script compares the clients until they are equal. Equal means the same content, the same edits and the same deletions. It then compares them with what is in Postgres.
5. It prints the result and saves it as JSON in `tools/simulate/results/`. A lost edit or a difference makes the run fail.

| Measure | Target | Measured |
| --- | --- | --- |
| Edit to every connected client, p95 | under 250 ms | 73 ms |
| All equal after the last edit or reconnect | under 2 s | 323 ms |
| Edits lost | 0 | 0 |

### With two servers

`pnpm sim --servers 2 --redis-outage 15`

The clients take turns, so 25 are on each server. The servers reach Redis through a small relay inside the script. For 15 s in the middle of the run the relay breaks the connections and refuses new ones, which looks to the servers like Redis stopping.

| Measure | Redis there | Redis gone for 15 of 60 s |
| --- | --- | --- |
| Edit to every connected client, median | 27 ms | 29 ms |
| Same, p95 | 94 ms | 6.0 s |
| Slowest | 237 ms | 9.4 s |
| All equal after the last edit or reconnect | 27 ms | 7 ms |
| Edits lost | 0 of 11,138 | 0 of 11,095 |

An earlier run was repeated with Redis itself stopped for 8 s and started again: 0 of 5,661 edits lost, slowest 9.2 s, all equal.

The [README](../README.md#does-it-hold-up) has all numbers and names the machine. "Connected" leaves out edits whose author or reader was offline in between, because then the wait is intended. Those edits still count as lost if they never arrive.

**What the first run found:** p95 was 633 ms. The server was at 26% of a core, but every edit went to every device as a message and a disk write of its own. Now the server sends what it stored together as one message, and a device merges what arrives while it is writing. The devices do about a quarter of the work they did.

Look at `clientThreadsBusyPercent` before trusting a slow result. Near 100% the script is the bottleneck, not the app.

**Storage:** `--storage` types a 5,000-word page with one stored edit per keystroke, which is the worst case. It reports rows, bytes and load times before and after compaction. Bytes are the edits themselves, without what Postgres adds per row.

## Continuous checks

GitHub Actions, free for public repositories: types, lint, unit, integration, and browser tests in Chromium and WebKit on each push. Each run starts Postgres, Redis and the object store from `compose.yaml`. The full simulation runs by hand, because shared runners give unreliable timings.
