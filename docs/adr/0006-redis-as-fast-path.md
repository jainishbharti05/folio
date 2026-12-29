# 6. Redis for speed, Postgres for truth

Status: accepted 29 December 2026. Agree, with a correction.

## Context

You chose Redis pub/sub per page and noted that duplicates are harmless. That is right. The danger is the opposite: pub/sub does not keep messages for a server that is briefly disconnected.

## Decision

Publish on Redis after the commit. Every 10 s each server checks its active pages against Postgres and applies what it missed. Redis runs only in the two-server setup.

## Alternatives

- **Redis Streams**: keeps messages, but is then a second log to trim, next to the one in Postgres.
- **Postgres LISTEN/NOTIFY**: one service less, and fine for edits. Payloads are limited to 8,000 bytes and cursor traffic would load the database.
- **Sticky routing**: avoids the problem, and makes restarts and balancing harder. Kept for later, as you said.

## Consequences

- One indexed query per active page every 10 s.
- A single server needs no Redis, which helps free hosting.
