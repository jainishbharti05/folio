# 26. The demo runs on Vercel's free plan

**Status:** accepted, 2026-12-30. Adds to [ADR 13](0013-local-hosting.md), which stays as it is for development.

## Context

Jainish wants Folio online as a light demo, at no cost. Vercel runs functions, not processes: one lives for at most 300 seconds on the free plan, and stands still while it has no request. Folio's server holds a WebSocket per device, and its worker runs all the time.

## Decision

| Part | Where |
| --- | --- |
| App, API and sync | Vercel. The whole Fastify server is one function |
| Postgres | Neon |
| Redis, because Vercel may start several copies of the server | Upstash |
| Images | Vercel Blob, a private store behind the same `ObjectStore` interface |
| Worker | Inside functions, see below |

- **One codebase.** `createApp` takes a small `Hosting` object with what differs. A plain process passes none, so Docker and local development work as before.
- **Sockets close after about 280 seconds** and the app connects again, as after a restart. What was typed at that moment waits on the device and is sent again.
- **Worker jobs repeat while someone is connected.** After the last person leaves, they run once more, and the time of the next reminder is planned as a one-time schedule. That run sends what is due and plans the next one.
- **A regular run every 6 hours** cleans up and plans the reminders of the next 7 hours. It also catches anything the other way missed.
- **Photos over 4 MB are made smaller in the browser**, because Vercel refuses requests over 4.5 MB. The server keeps at most 1600 pixels of width anyway.
- `pnpm build:vercel` writes the finished output, and applies migrations when it runs for production.

## Alternatives

- **A free Oracle Cloud machine.** Runs everything as it is, with instant reminders. It needs more setup and care. Still the better place if people use Folio every day.
- **Check for reminders every 15 minutes.** Simpler, but it keeps the database awake all month, and Neon's free hours would run out.

## Consequences

- With nobody connected, a reminder can be up to about 15 minutes late, because the free plan spreads scheduled runs over that time.
- The first visit after a quiet time is slower, because the function and the database have to wake up.
- Each part has a free limit. Reaching one pauses that part and costs nothing.
- The free plan allows 500 planned runs a month. After that, reminders wait for the regular run or the next visitor.
