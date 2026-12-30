# Failure modes

Detection is by structured logs and a `/metrics` endpoint on each process. The Compose setup does not include a monitoring stack. That would be an addition to ask you about.

| What fails | What the user sees | What the system does | How I detect it |
| --- | --- | --- | --- |
| **Network drops** | "Offline, saved on this device" | Edits go to IndexedDB, retry with backoff | Client state. Server: `ws_closed` by reason |
| **Network looks up but is dead** | "Reconnecting" within 30 s | Ping every 15 s. Two missed closes the socket. | `ws_ping_timeout` |
| **Server crashes** | "Reconnecting", then "Synced" | Unacknowledged edits are still on the client and are sent again | Process restarts, health check |
| **Server deployed** | Same, shorter | Stops accepting, closes sockets with a "restart" code, clients reconnect at random times | Release log |
| **Postgres down** | "Syncing", with marks on blocks. Typing works. | No acknowledgement and no broadcast without a commit. The server closes rooms after 10 s of failures. | `db_errors`, `/ready` fails |
| **Postgres slow** | "Syncing" stays longer | Updates are grouped into larger transactions. Queue limit per room, then sockets close. | `ack_latency` p95 over 500 ms |
| **Redis down** (two servers) | Others' edits come up to 10 s late, some cursors vanish | Servers read missing rows from Postgres | Log: "Redis is gone", "Got edits that other servers had stored" |
| **Redis loses a message** | Up to 10 s late | Same check | Log: "Got edits that other servers had stored" |
| **Worker down** | Reminders late. Tasks still right on the device. | Work waits in Postgres and is done on restart, late reminders are marked | Age of the oldest `page_changes` row and of the oldest due reminder |
| **Worker dies while sending** | Perhaps a second sound | Lease ends after 60 s, sent again with the same tag | `deliveries_retried` |
| **Push service down** | Reminder late, or only in the app | Retries for about an hour, then `failed` | `push_failed` by status |
| **User blocked notifications** | Overdue mark in Tasks, note in Reminders | Subscription removed on 404 or 410 | `push_gone` |
| **Object store down** | Status: "1 image to upload". Images that are on the device still show. "Couldn't publish. The old version is still up." | Uploads wait on the device and are tried again. The post pointer does not move. | Log: "The object store answered", with the status |
| **Device storage full** | "Not saved, device is full" | Text stays in memory and still goes to the server if connected. Offers a copy or download. | Client error report |
| **Browser clears storage** | Pages load again after sign-in. **Unsynced edits are lost.** | Asks for persistent storage. Settings shows whether it was given. | Not from the server. A client that starts empty on a known device is counted. |
| **Browser blocks IndexedDB** | "This browser won't let the app save on this device. Edits are kept only while connected." | Runs from memory | Client error report |
| **Malformed update** | "This edit couldn't be synced", with a download | Decoded before it is stored. Refused, socket kept. | `updates_rejected` by reason, alert on any |
| **Huge document** | At 20 MB: "This page is full" | Updates refused, page still readable | `doc_bytes` |
| **One client floods** | That client: "Syncing" | Rate limit, then close | `rate_limited` |
| **Compaction result does not match** | Nothing | Transaction rolled back, log kept | `compaction_mismatch`, alert on any |
| **Client clock is wrong** | Times on that screen may be wrong | Server uses its own clock for reminders, expiry and order | `WELCOME` time against the client's, warned in the app over 2 min |
| **New app version waits** | Nothing. The new version opens at the next start, or when the tab is next in the background | Chromium may switch only after the old version was idle for 30 s. The app never reloads by itself while you can see it | n/a, by design |
| **Old app version** | Update-required screen for affected pages | Version check before the editor opens the page | `schema_refused` by version |
| **Backup restored, server is behind** | Nothing | Clients hold newer state and send it back when they connect. Only edits still on some device return. | Clients ahead of the server on `OPEN` |
| **Removed from a team while offline** | On reconnect, its notes go. Unsent edits are offered as own notes. | Server refuses the edits | `updates_rejected` with reason `role` |
| **Google or GitHub sign-in down** | "Google didn't finish signing you in" | Existing sessions keep working | OAuth callback errors |
