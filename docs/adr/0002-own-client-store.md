# 2. Our own IndexedDB store instead of y-indexeddb

Status: accepted 29 December 2026. Disagree with you.

## Context

The brief names y-indexeddb. It is MIT, about 200 lines, and its last release was in November 2023. I read its source.

## Decision

Write a store of about the same size with the `idb` helper (ISC): one database per account, all pages in it.

## Alternatives

- **y-indexeddb**: it does not report when a write ends or fails, so the app could not honestly say "Saved on this device". It cannot record "this is unsent" in the same transaction as the edit. It makes one database per page, which makes signing out and counting space awkward with hundreds of pages.
- **SQLite in the browser**: stronger queries, a large download, and more to go wrong. Not needed.

## Consequences

- About half a day more work, plus tests for crashes and full disks.
- The status text is true, which is the main promise of the interface.
- We own storage upgrades. The database has a version from the first day.
