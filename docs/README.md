# Plan

Status: approved by Jainish on 29 December 2026. Phase 1 is being built. The app is called Folio.

Read these three first:

1. [Work plan](work-plan.md): phases, weekly chunks and acceptance checks
2. [Architecture](ARCHITECTURE.md): components and the paths of an edit, a reminder and a post
3. [Risks and open questions](risks.md)

Then, by subject:

| Subject | File |
| --- | --- |
| Tables, constraints, client storage | [data-model.md](data-model.md), [schema.sql](schema.sql) |
| Sync messages, catch-up, compaction | [sync-protocol.md](sync-protocol.md) |
| Teams, roles, invites, where checks happen | [permissions.md](permissions.md) |
| Scheduler, push, duplicates | [reminders.md](reminders.md) |
| Notes, blocks and formatting tools | [writing.md](writing.md) |
| Images and drawings | [media-and-drawings.md](media-and-drawings.md) |
| Public posts | [publishing.md](publishing.md) |
| What breaks and what the user sees | [failure-modes.md](failure-modes.md) |
| Tests and proofs | [testing.md](testing.md) |
| Look and feel | [design/direction.md](design/direction.md), [design/screens.md](design/screens.md), [design/sample.html](design/sample.html) |
| Layout, conventions, names, env files | [repository.md](repository.md) |
| Running it on a server of your own | [oracle.md](oracle.md) |
| Decisions | [adr/](adr/) |

## Your answers, as I applied them

| Answer | In the plan |
| --- | --- |
| 1, 3, 5 to 8: defaults | Applied as written in the question list. |
| 2: no team workspaces | **Replaced** by your later message. There are now team workspaces, and single notes can still be shared ([ADR 15](adr/0015-team-workspaces.md)). |
| 4: invites, and access is permanent for that account | **Changed** by your later message. Notes are shared with people by address, and one public link opens a note without signing in ([ADR 23](adr/0023-sharing-with-people.md)). Teams keep their invite links, and access stays after a link ends. An owner can still remove the person. |
| 9: pages and posts can have images and drawings | Text pages can hold image blocks and drawing blocks. A drawing can also be a page of its own. Both kinds can be published. This replaces "rich text or a canvas" in the brief. |
| 10: no costs, run locally in Docker | Everything runs in Docker Compose. AWS is out of the plan. Free ways to go online are listed in [ADR 13](adr/0013-local-hosting.md) for a later discussion. |
| Later: notes, tasks, reminders, blog, team workspace, shared notes, more formatting | Each has its own place in the sidebar and in the [work plan](work-plan.md). Formatting is in [writing.md](writing.md). |
| Later: redo the design | New direction and sample, after studying Notion, Craft, Bear, Things and Linear |
| 10: who writes the code (not answered) | I assumed I write and you review. |

## What I checked, and how

Library versions and licenses come from the npm registry on 29 December 2026. Behavior marked **tested** was run in a throwaway script against these versions, not taken from memory.

| Claim | Result |
| --- | --- |
| Tiptap deletes blocks it does not know from the shared document | **Tested.** It does by default, just by opening the page. With `enableContentCheck: true` it reports an error and leaves the document alone. |
| Cutting and pasting a task loses a due date someone else set at the same time, if the date is a block attribute | **Tested.** The date set by the other person was lost. |
| Two concurrent due dates can both be kept in a `Y.Map` and seen by every client | **Tested.** Both survive until the next change replaces them. |
| Two documents can have equal state vectors but different content | **Tested.** Deletions are not in the state vector. |
| An update that arrives before one it depends on survives a snapshot | **Tested.** The snapshot keeps it pending and it applies later. |
| `DELETE ... WHERE id <= max_seen` during compaction can lose edits | **Tested** on Postgres 16. A slow transaction with a lower id was deleted without being in the snapshot. |
| Two or more workers never claim the same reminder | **Tested** with 8 connections, 2,000 reminders and 2 devices: 4,000 deliveries, no duplicates. |
| `schema.sql` is valid, and `effective_role` gives the right answer for a team owner, a member with extra rights, an outside guest and a stranger | **Tested** on Postgres 16. |
| Size after compaction | **Tested.** 10,000 characters typed in order: 200 KB of updates became 10 KB. 10,000 random edits by 50 people: 212 KB became 120 KB. |
| Tiptap can render HTML on the server without a browser | **Tested.** It also escaped HTML and dropped a `javascript:` link. |
| SeaweedFS works as an S3 store for storing, reading and deleting files, with signed requests | **Tested** with version 4.59 and `aws4fetch`. |

Not checked yet, because it needs the real app: push on an iPhone, and Yjs merge speed on a phone.
