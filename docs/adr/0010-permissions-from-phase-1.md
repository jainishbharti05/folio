# 10. Roles are enforced from phase 1

Status: accepted 29 December 2026. Changes your phase order.

## Context

The brief puts roles in phase 4, but phases 1 and 3 need two people on a page.

## Decision

The workspace and page member tables, `effective_role` and all server checks come in phase 1. Team screens, the share dialog and invites stay in phase 4. Until then a development command adds a member. The role is cached on the connection, updated when it changes, and reread every 30 s.

## Alternatives

- **All in phase 4**: means reworking every room and route late, when time is shortest.
- **Query the role for each message**: exact, and a database read for each keystroke.

## Consequences

- Phase 1 is a little larger, phase 4 smaller.
- If a change message is lost, old access can last 30 s.
