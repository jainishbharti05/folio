# 20. Refused edits are put aside until the person decides

**Status:** accepted, 2026-12-30. It replaces the automatic copy that phases 1 to 3 made when a note with unsent edits was deleted elsewhere.

## Context

Someone edits offline. Meanwhile they become a viewer, are removed, or the note is deleted. The server refuses the edits. An edit can't be taken out of a Yjs document again, so the device can't go on with the same document.

Before, the device made a new note from the copy at once. That is right when the person wants to keep the edits. But it also leaves a full copy of a shared note in the notes of someone who may have been removed from it on purpose, without a question.

## Decision

- The whole copy, with its images and tasks, moves to a store of its own on the device. The note starts over from the server's version, or goes away.
- A dialog asks: **Save as my own note** or **Discard**. It can't be closed without an answer, and it comes back after a restart. Signing out counts these copies as edits that would be lost.
- Before putting anything aside, the device sends the edits once more. The server may have stored them while the person could still edit, and only the confirmation was lost.
- Without edits that are only here, there is no question.

## Alternatives

- **Keep the copy at once, as before.** Nothing can be lost, but it fills My notes with copies that nobody asked for.
- **Undo only the refused edits.** Yjs has no way to remove an update from a document. Building the difference by hand would have to understand every kind of block.

## Consequences

- The local storage version is 5.
- A saved copy is a new note with new history. It has no link to the shared one.
- Images that were never on this device are missing in the copy, and the dialog says how many.
- Someone who could read a note could always have copied it. The dialog doesn't change that.
