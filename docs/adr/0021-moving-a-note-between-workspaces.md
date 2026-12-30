# 21. Moving a note between workspaces needs an owner and a connection

**Status:** accepted, 2026-12-30.

## Context

Moving a note inside its workspace changes only where it is listed, so any editor can do it, also offline. Moving it to another workspace changes who can open it. Everyone in the old workspace loses it, and everyone in the new one gets it.

## Decision

- Only an owner of the workspace that a note is in can move it out. For My notes that is always you. In a team, editors can't.
- The person also needs to be an editor or owner of the destination. The note lands at its top level.
- It is a request to the server, not a command in the queue for offline changes. The app shows the new place when the server has said yes.
- The notes inside go along, and so do the people that single notes are shared with.
- The dialog says by name who will gain access and who will lose it.

## Alternatives

- **Let editors move notes out.** One editor could then empty a team by moving its notes to their own.
- **Allow it offline.** The names in the dialog may be old by the time the move arrives. Someone could then get a note that nobody meant them to have.
- **Copy instead of move.** The copy has no shared history, and edits that others are making would stay in the old note.

## Consequences

- An editor who wants to take a note along has to ask an owner, or copy its text.
- An owner of My notes who moves a note to a team where they are only an editor can't move it back. The dialog says so.
- Tasks in a moved note keep the person they are assigned to. If that person can't open the note any more, their reminder is cancelled.
