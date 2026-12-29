# 9. The page list is a queue of commands, not a CRDT

Status: accepted 29 December 2026. New decision.

## Context

Pages must be created, moved and deleted offline. A tree in a CRDT can form a loop when two devices each move one page under the other.

## Decision

The client makes the id, applies the change and queues a command. The server applies commands in arrival order and refuses a move that would form a loop. Each command has an id, so a repeat does nothing.

## Alternatives

- **A Yjs document per workspace for the tree**: reuses the sync layer. But a guest with one shared note must not see the rest of the tree, and it needs rules to break loops the same way on all devices.
- **Online only**: breaks the promise of the product.

## Consequences

- If you move a page on two offline devices, the one that connects last wins. In a team this can also be two people. The list shows the result at once, and a move loses no content.
- If the server refuses a move, the page returns to its place with a message.
