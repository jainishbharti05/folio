# 15. Team workspaces next to personal ones

Status: accepted 29 December 2026. Follows your message of 29 December, and replaces the default you accepted in question 2.

## Context

The first plan had one workspace per person and sharing per note. You asked for shared team workspaces and shared notes.

## Decision

Two kinds of workspace, personal and team, in the same tables. Members of a team have one role for all its notes. A single note can still be shared with anyone. Your role on a note is the stronger of the two, worked out by one database function.

## Alternatives

- **Private notes inside a team, or a role per folder**: what Notion offers. It needs rules for taking rights away, and is where permission mistakes come from. Private notes go in My notes.
- **Subnotes inherit sharing**: convenient, and moving a note would then silently change who can read it.
- **Separate accounts per team**: simple for the server, and breaks "all my tasks in one list".

## Consequences

- About a week more work, mostly screens and tests, in phase 4. The tables and checks are there from phase 1, so nothing is rebuilt.
- Joining a team stores all its notes on your device, and leaving removes them.
- Editors in a team can delete notes. Any team editor can bring them back for 30 days, from Recently deleted.
