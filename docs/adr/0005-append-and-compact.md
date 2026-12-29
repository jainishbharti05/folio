# 5. Append updates, snapshot, delete exactly what was read

Status: accepted 29 December 2026. Agree, with a correction.

## Context

The plan is to append updates, snapshot from time to time, and delete what the snapshot covers.

## Decision

As you planned. A page is compacted at 200 updates, or after 10 minutes with at least 20. The transaction deletes the ids it read, never a range.

## Alternatives

- **Delete by highest id**: loses edits. Postgres gives out ids before commit, so a lower id can appear later. Reproduced on Postgres 16.
- **Store the whole document on each change**: simple, but rewrites a large value for each keystroke.
- **Keep every update**: gives history, grows forever. You cut history.

## Consequences

- No version history. Adding it later means keeping old snapshots.
- How much space it saves depends on the edits: from 200 KB to 10 KB for text typed in order, from 212 KB to 120 KB for scattered edits by 50 people.
