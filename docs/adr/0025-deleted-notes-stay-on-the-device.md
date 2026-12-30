# 25. Deleted notes stay on the device while they can be restored

**Status:** accepted, 2026-12-30.

## Context

Until now a device kept a deleted note only for Undo, and forgot it when the app was opened again. Recently deleted makes a note restorable for 30 days. A note can be deleted with edits that never reached the server, because the server takes no edits of a deleted page. Forgetting the note would lose them, and restoring it later would bring back an older text.

## Decision

- The page list from the server also names the deleted pages that this person can restore: those in workspaces where they are an editor or owner, for 30 days.
- A device that has a deleted note keeps its content as long as the note is in that list. Its unsent edits wait, and are sent if someone restores the note.
- Restoring is a command in the same queue as deleting, so it works offline. A device that never had the note shows it again after the next connection.
- After 30 days the worker deletes the pages and their images for good. It takes the same lock as restoring, so a note that someone restores in the last moment stays.
- A pin is also a command in that queue. It is stored per person, and anyone who can open a note can pin it.

## Alternatives

- **Send the last edits before the deletion.** Every device would then see the newest text at once. But the queue would have to wait for a document in the middle of its commands, and could get stuck there.
- **Ask the server for the list when Settings opens.** Less to store, but nothing could be restored offline.

## Consequences

- A deleted note takes up space on the device for up to 30 days.
- If a note was deleted with unsent edits and is restored on another device, those edits arrive once the first device is online again.
- Without an object store the worker deletes nothing for good, because it could not delete the images.
