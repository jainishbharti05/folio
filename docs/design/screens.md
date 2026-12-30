# Screens and states

## Sync states

One place, always the same: top right of every screen. On phones only the mark is shown. Text and mark, never colour alone.

| State | When | Text | Marks on blocks |
| --- | --- | --- | --- |
| Synced | Everything is confirmed. After being offline, only once all of it has arrived. While online, a sync shorter than 1.5 seconds is not mentioned | Synced | None |
| Syncing | Unconfirmed for more than 1.5 s while connected | Syncing | On unconfirmed blocks, after the same 1.5 s |
| Offline | No connection | Offline, saved on this device | On unconfirmed blocks, and a dot beside the note in lists |
| Reconnecting | The connection was just lost, first try to get it back | Reconnecting, saved on this device | On unconfirmed blocks |
| Not saved | Writing to this device failed | Not saved, device is full | Red, on blocks at risk |
| No access | Server refused edits | Your access changed | See the dialog below |

- **No nagging:** no pop-up for going offline or coming back. The 1.5 s delay means normal typing never flickers between states.
- **Only two states interrupt**, because work is at risk: not saved, and no access.
- Clicking the status opens details: last sync time, notes with unsynced edits, images waiting, and a Retry button.
- Screen readers hear changes to offline, synced after offline, and not saved. They do not hear each sync.
- "Not saved" keeps the text on screen and offers **Copy text** and **Download note**. Closing the tab asks first.

## Layout

```
Laptop
+--------------+------------------+-----------------------------------+
| Folio    [+] |  All Mine Shared | Team / Note     Synced  AK  Share |
| Home         |  Pinned          | [Text v] B I U S  ...  toolbar    |
| Notes        |  Note   [cover]  | ~~~~~~~~~~~ cover ~~~~~~~~~~~~~~~ |
| Tasks      4 |  This week       |   [icon]                          |
| Reminders  2 |  Note   [cover]  |   Title                           |
| Blog         |  Note   [cover]  |   Text                          o |
|              |                  |   ( ) Task            Fri 8 Jan AK|
| My notes   + |                  |                                   |
| Clinic team +|                  |                                   |
| Shared       |                  |                                   |
+--------------+------------------+-----------------------------------+

Phone: one column. Tabs at the bottom: Home, Notes, Tasks, Reminders, Blog.
Notes opens the list, then the note. The toolbar sits above the keyboard.
```

- The note list hides under 860 px and with `Ctrl/Cmd` + `\`. The sidebar hides under 700 px. Teams on a phone are at the top of the Notes list.
- Note text is left aligned, at most about 660 px wide. A note can be set to wide.
- "o" marks a block that is only on this device.

## Screens

| Screen | Contents | Empty | Loading | Error |
| --- | --- | --- | --- | --- |
| **Sign-in** | Name, one sentence, a cover pattern, two buttons: Continue with Google, Continue with GitHub. | n/a | The pressed button says "Opening Google" | "Google didn't finish signing you in. Try again." After more than ten minutes at Google: "That took too long to finish. Try again." Unverified address: says to verify it, or to sign in as before. Offline: "Connect to the internet to sign in the first time." |
| **Home** | Date, recent notes as cards, today's tasks | "Write your first note" with **New note** | From the device. First time on a device: "Getting your notes, 12 of 40" | Same as each part |
| **Notes** | List with filters and pins, open note beside it, tree in the sidebar | "No notes yet." Shared: "Notes people share with you appear here." | From the device, no spinner | "Couldn't move the note. It's still where it was." |
| **Editor** | Toolbar, cover, icon, title, body, people, status, Share | Title "Untitled". Body: "Write, or press / to add something" | From the device. Not yet stored: grey lines after 300 ms | Not on this device and offline: "This note isn't on this device yet. It will open when you're back online." Deleted: "This note was deleted." |
| **Tasks** | Assigned to me, one tab per team, Done. Grouped: Overdue, Today, This week, Next week, Later, No date | "Nothing assigned to you. Add a task here, or type [] in any note." | From the device | "Still getting 3 notes. More tasks may appear." |
| **Reminders** | By day: coming up, then the last 7 days if the task is still open. Which devices get them, with a test and Remove | "No reminders. Add one here, or set a date on any task." | From the device | "This browser blocks notifications. Here is how to allow them." |
| **Blog** | Published with newer changes, drafts, published, unpublished. Read, Republish, Unpublish, Publish, Remove from drafts. **New post** opens an empty post in the editor, **Publish a note** picks one you have | "Write a post here, or publish a note you already have." with **Write a post** and **Publish a note** | Saved list, then updated | Offline: list shown, publishing off, "Publishing needs a connection." |
| **Team overview** | Name, cover, people, Invite, notes, open tasks by person | "Only you are here. Invite someone, or write the first note." | From the device | "This team isn't here. It was deleted, or you're no longer in it." |
| **Drawing** | Full page, or a block. Tools at the bottom, zoom at the right, others' cursors with names | "Draw here" with the tool keys | From the device | Over 2,000 elements: "This drawing is getting slow. Consider a second one." |
| **Share dialog** | Search for a person with suggestions, then Can view or Can edit. People and roles. For a note: the link for anyone, **Publish to blog**. For a team: invite links | "Only you can open this." Nobody found: "You can type a whole email address." | Current list, then updated | Offline: "Sharing needs a connection." with controls off. Google contacts don't answer: suggestions from Folio only |
| **Accept invite** | Who invited you, name of the team, role, **Accept** | n/a | "Checking the link" | "This link no longer works. Ask Asha for a new one." |
| **Publish** | Address, preview, checks, **Publish** | Not published yet | "Waiting for your last edits to sync", "Publishing" | "Couldn't publish. The old version is still up." |
| **Public post** | Cover, title, author, date, text, images, drawings | n/a | Plain HTML | 404: "No post at this address." 410: "The author unpublished this post." |
| **Update required** | "This note was changed by a newer version of the app. Your edits on this device are safe. **Update now**" | n/a | "Updating" | Offline: "Connect to the internet to update. Your edits are kept." |
| **Settings** | Account and sign out, theme, space used, time zone, recently deleted with **Restore** | "Nothing here. Notes you delete can be restored for 30 days." | From the device | n/a |

Home and Settings were not on your list. Home is one screen made from data the app already has. Settings holds what is about you and this device. The devices for reminders are on the Reminders screen, next to what they get.

**Pins:** **Pin to top** in a note's menu puts it under Pinned at the top of the list. A pin is yours alone, also on a shared note.

**Theme:** the sun or moon at the foot of the sidebar changes between light and dark. On a phone it is at the top of Home. Settings also has **Match system**, which is how the app starts.

### The + button

**+** at the top of the sidebar makes what the open section is about: a task in Tasks, a reminder in Reminders, a post in Blog, and a note everywhere else. On the page of a team it makes a note in that team. A drawing is among the notes, so the pencil beside **+** in the list and in the sidebar makes one. Tasks and Reminders also have a row for it above the list, which is how it works on a phone.

The dialog shows the text large, then every choice at once: the date (No date, Today, Tomorrow, Next week or a calendar), the time, and the reminder. A new task starts with no date, no time and no reminder. A new reminder starts at a full hour, today or tomorrow. One line says when the reminder will arrive. Enter adds it. Only the button that finishes the form is solid green; what is chosen has a green outline and tint.

A new task needs only its text. A new reminder starts with the next full hour, and can't be added without a time that is still to come. A task without a note opens in a small dialog where it can be changed or deleted, with Undo.

## Messages that need care

| Situation | Text | Actions |
| --- | --- | --- |
| Two due dates | "Two dates were set while offline: **Fri 8 Jan** by you, in use now, and **Mon 11 Jan** by Ben." On the task, until settled | Keep Friday, Use Monday |
| Lost edit access | "You can only view *Launch notes* now. Your 3 edited blocks weren't added to it." | Save as my own note, Discard |
| Sign out with unsynced edits | "2 notes have edits that are only on this device. Signing out deletes them." | Stay signed in, Sign out and delete |
| Late reminder | "Was due at 15:00: Call the printer" | Opens the task |

## Keyboard

| Keys | Action |
| --- | --- |
| `/` | Insert menu. Arrows, Enter, Escape. Typing filters. |
| Text and block shortcuts | See [writing.md](../writing.md) |
| `Alt` + `F10` | Go to the toolbar |
| `Alt` + up / down | Move block |
| `Ctrl/Cmd` + `Enter` | Tick the task |
| `Ctrl/Cmd` + `.` | Set the due date |
| `Ctrl/Cmd` + `Alt` + `N` | The same as **+** |
| `F6` | Move between sidebar, list, header and note |
| `V H R A P T E` in a drawing | Select, move around, rectangle, arrow, pen, text, erase |
| `Tab`, `Enter`, arrows in a drawing | Next element, write in it, move it. With `Shift`, arrows move it further |
| `Ctrl/Cmd` + `D`, `A`, `Z` in a drawing | Duplicate, select all, undo |
| `[` `]` in a drawing | Send to back, bring to front |
| `+` `-` `0` `1` in a drawing | Zoom in, zoom out, 100%, show everything |
| `Escape` in a drawing | One step back, and in the end back to the note |

Final keys are checked against browser and screen reader shortcuts in phase 1.

**Focus:** a new note puts the cursor in the title, Enter moves to the text. Closing a menu or dialog returns focus to where it was. Someone else's edit never moves your cursor or scrolls your note.
