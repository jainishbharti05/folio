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

- **Property test:** 2 to 5 clients, random inserts, deletes, task changes and shape moves. A fake network delays, repeats, reorders and drops. After it heals, all are equal. A failure prints a seed to replay.
- **Compaction race:** edits run while compaction runs in a loop. Nothing is lost. The test includes a transaction held open with a lower id, the case that broke the simple version.
- **Two servers:** Redis is stopped and started during edits.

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
- Expired, revoked and wrong invite tokens. Session revoked while connected.
- Every image address with every role.
- Team role and note role together: the stronger wins, for every pair.
- Removed from a team during a session: all its notes close, except those shared with you directly.
- The last owner cannot leave, even when two owners leave at the same moment.

## Reminders

The scheduler takes its clock as a parameter, so tests do not wait.

- Two workers, 1,000 due reminders, two devices: 2,000 deliveries, one attempt each.
- A worker killed between sending and marking: sent twice with the same tag.
- Set offline, synced before, just after, and two days after the due time.
- Zones with daylight saving changes, and days without a time.
- A fake push service returns 201, 410, 429 and nothing.
- By hand once a phase: a real push on Chrome and Firefox, and on an iPhone if you have one.

## The 50-client script

`pnpm sim --clients 50 --seconds 60 --offline 0.2`

1. Starts 50 clients in Node using the real client sync code with in-memory storage. They run in 4 worker threads, so the script itself is not the bottleneck.
2. Each types about 4 characters a second into one page, with some deletes, formatting and task changes. 20% go offline for random periods.
3. Each edit has an id. The script records when each client first has it, giving the time from edit to everyone.
4. All stop. It measures the time until all 50 are equal.
5. It prints and saves JSON: p50, p95 and p99 edit-to-everyone time for connected clients, time to settle, server memory and CPU, bytes in and out, and the result of the equality check.

| Measure, on your Mac | Target |
| --- | --- |
| Edit to every connected client, p95 | under 250 ms |
| All equal after the last edit or reconnect | under 2 s |
| Edits lost | 0 |

The targets are my estimates. The README reports what is measured, with the machine named. If a target is missed, it says so.

**Storage:** the same script with `--storage` types a 5,000-word page, and reports rows and bytes in Postgres before and after compaction, page load time before and after, and client database size.

## Continuous checks

GitHub Actions, free for public repositories: types, lint, unit, integration, and Chromium browser tests on each push. The full simulation runs by hand, because shared runners give unreliable timings.
