# 16. Tasks without a note live in one hidden page per workspace

**Status:** accepted, 2026-12-30. Asked for by Jainish at the phase 2 review.

## Context

Tasks and reminders were only possible inside a note. They should also be possible on their own, offline and synced like everything else. A reminder is a task with a date and a notification, so one answer covers both.

## Decision

Each workspace has at most one page of kind `tasks`. No editor opens it and it is not listed among the notes. Its tasks are the same blocks and the same `tasks` map as in a note.

- **Its id is the id of the workspace.** Two devices that both make it while offline make the same page, and their contents merge. A constraint in Postgres holds this.
- It is made with the first task, by the same `create` command as a note. The server accepts a second `create` as a repeat. It refuses to move or delete the page, or to put notes inside.
- Phase 4 gets a task list per team without further work.

## Alternatives

- **A table of tasks with an API of its own.** It would need its own offline queue, conflict rules, permissions and reminder path, all of which pages have.
- **An ordinary note called "Tasks".** People could delete it by accident, and two offline devices would make two of them.
- **One page per task.** Simple to share one at a time, but every task would cost a document, a list entry and a fetch.

## Consequences

- Sync, compaction, reminders and the two-date conflict work unchanged.
- Everyone who can open a workspace can see all of its loose tasks. A task for fewer people belongs in a note.
- Older versions of the app don't know this kind of page, so the protocol version went from 1 to 2. They ask for an update before they sync again.
