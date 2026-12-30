# Reminders

## Rules

- A task has one assignee, at first its creator, and one reminder: none, at the due time, 1 hour before or 1 day before. The default is at the due time.
- A task due on a day with no time counts as 09:00 in the zone it was set in. **My call**, change it if you prefer another time.
- The instant is fixed when you set it. If you fly to another zone, a 15:00 Kolkata reminder still fires at 15:00 Kolkata time. The app shows it in your current zone.
- Choosing a time that has already passed turns the reminder off in the picker. So a past `fire_at` on the server means the device was offline, not that someone chose the past.
- Completing, deleting or unassigning the task cancels the reminder.

## The Reminders screen

A list by day: coming up, and sent in the last 7 days. Each row shows the time, the task and its note. You can change or turn off a reminder there. Reminders that already came stay for a week if their task is still open. It reads the same task data as Tasks, so it works offline and needs no new server code. The bottom line says which of your devices get reminders.

In a team, only the assignee is reminded.

## From document to row

A due date is part of the page document. No separate request creates a reminder, so offline creation needs no extra code path.

1. The server commits the update and a `page_changes` row together.
2. The worker picks the page up within about a second. It takes the page's advisory lock, reads the document from Postgres, and rewrites that page's `tasks` rows.
3. It upserts `reminders`. If the time or person changed, or the reminder had been called off, `generation` goes up and the status returns to `scheduled`. If nothing changed, the row is untouched, so editing the task's text never sends a reminder again.
4. If `fire_at` has passed, by the **database** clock: under 24 hours, schedule it now. Otherwise mark it `missed`, which the UI shows as overdue. A reminder that was called off and comes back after its time is `missed` too.

## Scheduler

Two loops, each safe to run in any number of workers.

**Loop 1, every 5 s: find due reminders, create one delivery per device.** One statement, one transaction:

```sql
WITH due AS (
  SELECT id, user_id, generation FROM reminders
  WHERE status = 'scheduled' AND fire_at <= now()
  ORDER BY fire_at
  FOR UPDATE SKIP LOCKED
  LIMIT 100
), fan_out AS (
  INSERT INTO notification_deliveries (reminder_id, generation, subscription_id)
  SELECT d.id, d.generation, s.id
  FROM due d JOIN push_subscriptions s ON s.user_id = d.user_id
  ON CONFLICT DO NOTHING
)
UPDATE reminders r SET status = 'dispatched' FROM due WHERE r.id = due.id;
```

**Loop 2: send.** Claim deliveries that are ready, set them to `sending` with a 60 s lease, and commit. Then call the push service outside any transaction, so a slow push service does not hold database locks. Then record the result.

Just before sending, check that the reminder still has this generation, the task is not done and the user still has access. Otherwise mark it `skipped`. Whether it is late ("Was due at 15:00") is also decided here, by the database clock.

| Push service answer | Action |
| --- | --- |
| 201 | `sent` |
| 404 or 410 | Delete the subscription. The browser unsubscribed. |
| 429 or 5xx, or no answer | Retry after 30 s, 2 min, 10 min, 1 h, then `failed`. Follow `Retry-After` if given. |
| Other 4xx | `failed`, logged as an error. It means a bug or bad keys. |

The server only calls addresses of the known push services (Google, Mozilla, Apple, Microsoft), over HTTPS, and follows no redirects. The address comes from the browser, so without this check anyone could make the server call any host.

On Vercel there is no worker that runs all the time, so a reminder can be up to about 15 minutes late while nobody has Folio open. [ADR 26](adr/0026-demo-on-vercel.md) explains how it is woken up.

## How duplicates are avoided with two workers

- `SKIP LOCKED` gives each due row to one worker. I ran the statement with 8 connections and 2,000 reminders: every delivery was created exactly once.
- The unique key on reminder, generation and subscription stops a second row even if the statement runs again.
- One gap cannot be closed. If a worker sends the push and dies before writing `sent`, the lease ends and another worker sends it again. The push service offers no way to ask "did you already get this?". So delivery is **at least once**.
- To hide that repeat, both messages have the same notification `tag`, `reminder-<id>-<generation>`. The second replaces the first on screen. The person may hear a second sound.

The brief says "marks each as sent once". The alternative, marking before sending, loses a reminder on every crash. A missed reminder is worse than a repeated one.

## Push subscription flow

1. The app never asks for permission on load. After you set a reminder, a message says "This device won't get the reminder while Folio is closed. **Turn on notifications**", once per start.
2. The click asks the browser, subscribes with the public VAPID key and posts the subscription. It is stored under your account.
3. On each start, the app compares the browser's current subscription with the stored one and repairs it. Browsers can replace subscriptions.
4. If permission was refused, the app explains where to change it in that browser. It does not ask again.
5. The Reminders screen lists your devices, with **Send a test** and **Remove**. Signing out removes the current device.

The message carries the task text, page id and due time, encrypted to the browser as Web Push requires. A click focuses an open tab or opens the page at the task.

## iPhone

[WebKit's requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/): the site must be added to the Home Screen, its manifest must use `standalone` or `fullscreen`, and permission must follow a tap.

- In Safari on iPhone, the button in step 1 says **Show how** and leads to the steps for the Home Screen.
- The Home Screen app must be treated as a new device: you may need to sign in again and sync there.
- It needs HTTPS, so `http://<your laptop's address>` will not work. A free [Cloudflare quick tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) gives a temporary HTTPS address with no account. Its address changes each time, so this test uses the development sign-in, not Google. **While the tunnel is open, that sign-in is reachable by anyone who has the address**, so the server refuses to start with a public address and no `DEV_SIGN_IN_PASSWORD`.

Desktop Chrome and Firefox allow push on `http://localhost`. The laptop still needs internet, because messages go through the browser vendor's push service.

## Two people change a due date offline

Yjs would keep one value and drop the other without telling anyone. Instead, every due date is an entry of its own. A change removes the entries it can see and adds its own. If two people did that apart, both entries remain, and every client can see the conflict.

- The entry with the lowest random id counts as current, on every client and on the server. The reminder uses it. The pick is arbitrary but the same everywhere, and does not trust either device's clock.
- Under the task, until someone chooses: "Two dates were set while offline: **Fri 8 Jan** (Asha, in use) and **Mon 11 Jan** (Ben). Keep Friday / Use Monday".
- Any new date also settles it.

The other task fields (done, assignee, reminder) keep Yjs's normal behavior, one value wins. A wrong tick is easy to see and fix. A silently moved deadline is not.
