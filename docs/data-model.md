# Data model

The Postgres schema is in [schema.sql](schema.sql). The app says "note" and the code says "page", because a page can also be a drawing. This page explains the parts that are not obvious from the SQL, the inside of a document, and client storage.

## Postgres

| Table | Role | Lost if dropped? |
| --- | --- | --- |
| `page_updates`, `page_snapshots` | The documents | Yes. Clients that still hold the pages would send them back. |
| `workspaces`, `workspace_members` | Personal and team workspaces | Yes |
| `pages`, `page_members`, `awaited_people`, `page_links`, `invites`, `page_pins` | Page list and access | Yes |
| `page_changes` | Queue for the worker | No, a full rebuild refills it |
| `tasks` | Copy of tasks found in documents | No, rebuilt from documents |
| `reminders`, `notification_deliveries`, `push_subscriptions` | What to send, what was sent | Yes |
| `images`, `posts`, `post_revisions` | Metadata for files in the object store. An image is known by its page and its id. | Yes |

- **`page_updates.id` is not a safe cursor.** Postgres hands out identity values before commit, so id 7 can become visible after id 8. No query may assume "everything up to id N". Compaction and the worker delete exactly the ids they read.
- **A snapshot knows how many edits it was made of** (`merged_updates`). Together with the rows beside it, that is the number of edits a page ever had. A post remembers the number it was made from, so the app can tell that the page has changed since.
- **`post_revisions.delete_after`** says until when the files of a version can be read. The row comes before the files and goes after them, so no file is left behind.
- **`sort_key` uses `COLLATE "C"`** so Postgres and JavaScript sort keys the same way.
- **Due dates come in two shapes.** `due_at` is an instant. `due_on` is a calendar day, because "Friday" stored as midnight UTC becomes Thursday in some zones. Both keep the zone they were chosen in.
- **Schema version lives in `pages`, not inside the document.** An old offline client could overwrite a field inside the document, and the client must know the version before it opens the document ([ADR 7](adr/0007-schema-version-gate.md)).
- **Access has one definition**, the function `effective_role`: the stronger of your role in the workspace and your role on the page. The server caches its answer, and no code works it out again in another way.
- **A team always has an owner.** Leaving, removing and demoting lock the workspace row and refuse to touch the last owner.
- **Deleting a page** sets `deleted_at`, with an Undo right after and a short Recently deleted list in Settings. Its subpages are deleted and restored with it. The worker removes them for good after 30 days, with their images. Until then a device that has them keeps them, with edits that were not sent.

## Inside a page document (Yjs)

Text pages and drawing pages have the same shape:

```
Y.Doc
  title      Y.Text
  look       Y.Map              cover { pattern, palette, seed }, icon, font, text size, width
  body       Y.XmlFragment      rich text, bound to Tiptap. Starts with one empty paragraph,
                                because undoing down to no blocks at all looks like damage.
  tasks      Y.Map              one flat map with these keys:
               <taskId>/done       boolean
               <taskId>/assignee   userId
               <taskId>/remind     'none' | 'at-due' | '1h' | '1d'
               <taskId>/due/<entryId>   { value: { at, zone, allDay }, by }   normally one entry
  drawings   Y.Map              one flat map, with a key for each field of each element:
               <drawingId>/<elementId>/<field>   see media-and-drawings.md
```

- A task block in `body` holds only its text and a `taskId`. Its fields are in `tasks`. This keeps a due date when someone moves the block at the same moment, and lets Tasks change a task without opening an editor ([ADR 4](adr/0004-task-fields-outside-blocks.md)).
- `at` is the instant in UTC, fixed when the date is set. `zone` is where it was set, and gives back the day and time the person chose.
- The tasks and drawings maps are flat on purpose. With a map inside a map, two devices that both create the inner one lose what one of them wrote. I tested that with two due dates, and one was gone.
- An image block holds an `imageId`, the size and the words. The file is outside the document. Pages with images need page schema version 6.
- A drawing block holds a `drawingId`. A drawing page has exactly one drawing with a fixed id, `main`.
- A pasted copy of a task or drawing gets a new id and a copy of the data, so two blocks never share one record. A task pasted into **another note** keeps only its text: its fields stay with the first note. A drawing takes its elements along on the clipboard.
- Entries whose block was deleted stay in the document so undo works. The worker and Tasks ignore them.

## Client storage (IndexedDB)

One database per account, `folio-<userId>`. Its version is 8.

| Store | Key | Value |
| --- | --- | --- |
| `workspaces` | `workspaceId` | Name, cover, my role, members (names, for assigning tasks offline) |
| `pages` | `pageId` | Page-list row with title, preview and cover, my role, server schema version, head tag |
| `updates` | auto-increment, indexed by `pageId` and by `unsentIn` | Yjs updates. `unsentIn` is the page id until the server confirms the update, then it is removed. Merged when there are more than 200, sent and unsent apart. |
| `commands` | auto-increment | Page-list commands waiting to be sent |
| `refused` | id | Copies of notes with edits that the server refused, until the person decides |
| `images` | `pageId`, `imageId` | File, when it was last seen, and `unsentIn` as for updates |
| `tasks` | `pageId` | The page's tasks, for the Tasks screen. Copied from the document each time its content is stored. |
| `deletedPages` | `pageId` | Title, cover and time of what can be restored ([ADR 25](adr/0025-deleted-notes-stay-on-the-device.md)) |
| `meta` | name | Client storage version, last sync time |

- **Each edit is also in `localStorage` until its transaction is done.** A browser may drop a write that has started when the tab closes, and `localStorage` writes at once. The next start stores what is left there. Pastes over 100 KB skip this.
- **Each edit is a transaction of its own, committed at once.** An earlier version also updated a counter and the page list in it, and a browser test lost the last letters when the tab closed right after typing. Now the page list is updated afterwards, and opening the page repairs it if that step was missed. What is unsent is part of the same row, so recording it costs no second write.
- "Saved on this device" appears only after that transaction completes. y-indexeddb does not report when a write finishes or fails, which is one reason I would not use it ([ADR 2](adr/0002-own-client-store.md)).
- The app asks for persistent storage (`navigator.storage.persist()`). Browsers may refuse, and may then clear data under disk pressure. Settings shows the answer and space used.
- **Growth:** old updates are merged locally as on the server. Images are the bulk. Synced images not viewed for 30 days are dropped and fetched again when needed. Unsynced data is never dropped automatically.
- **Several tabs** share the database and pass updates over `BroadcastChannel`. Merging takes a Web Lock so only one tab does it.
- **Signing out** deletes the database. If anything has not synced, the app says what and asks first.
