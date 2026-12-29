# 3. A thin sync server of our own

Status: accepted 29 December 2026. Agree with you.

## Context

You lean towards writing it on the Yjs protocol packages. The alternatives are Hocuspocus 4.11 (MIT, active) and `@y/websocket-server` 0.1.5 (MIT, a small reference server).

## Decision

Write it with `ws`, `y-protocols` encodings and our own envelope. Plus a matching client, because the standard client opens one socket per page and has no acknowledgement for a stored edit.

## Alternatives

- **Hocuspocus**: the one I would choose if this were not a portfolio project. It has hooks for sign-in and storage, one socket for many pages, and read-only connections that tell the client an edit was refused. By default it stores the merged document 2 s after a change, so an acknowledgement does not mean "stored". It can be made to append every update, but then we would work around it.
- **@y/websocket-server**: no sign-in, roles or Postgres. A starting point to read, not to adopt.

## Consequences

- About two weeks of phase 1, against roughly one with Hocuspocus. This is where you wanted the effort.
- We must handle slow clients, limits and reconnects ourselves. They are listed in the protocol and tested.
- **Way back:** if two browsers do not stay in step by the end of week 6 of your overall plan, switch to Hocuspocus. Storage, roles and the document model stay the same.
