# 4. Task fields live beside the text, and a due date can hold two values

Status: accepted 29 December 2026. Extends your decision.

## Context

The usual way is to store a task's date as an attribute of its block. I tested that. Cutting and pasting a block deletes it and makes a new one, so a date set by someone else at the same time was lost. Also, one value silently wins when two people set a date.

## Decision

The block holds text and a `taskId`. Its fields are in a `tasks` map in the same document. Each due date is an entry with its own random id: a change removes the entries it can see and adds one. The entry with the lowest id is in use on every device. Two entries mean a conflict, shown to everyone until someone chooses.

## Alternatives

- **Attributes on the block**: simpler, loses dates on a move, and Tasks would need an editor to change a date.
- **Last value wins, plus a message**: the app cannot reliably tell who should see the message, because the losing value is gone.
- **A conflict for every field**: too much noise. A wrong tick is easy to fix.

## Consequences

- Pasting must make a new id and copy the fields. Undo must cover the map too.
- The map is flat, with keys such as `<taskId>/due/<entryId>`. A nested map per task lost one of two dates when both devices had to create it.
- This is a pattern on Yjs types, not a CRDT of our own.
- `by` in an entry is written by the client, so an editor could put another name there. It is only used in the message.
