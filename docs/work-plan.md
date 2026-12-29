# Work plan

Twelve weeks, 8 to 10 hours of your time each: weeks 4 to 15 of your overall plan. The first version took ten.

I assumed I write the code and you review, try it and learn it well enough to explain in an interview. If you want to write parts yourself, tell me which.

## Does it fit?

Yes, in twelve weeks, which Jainish chose on 29 December over cutting scope to stay at ten. Team workspaces add about a week. The full formatting tools, note covers, and the Home, Reminders and Blog screens add about another.

If time runs short inside the 12 weeks, cut in this order. Each keeps the phase's "done when":

1. Drawings on phones: view only
2. Resizing and multi-select on the canvas
3. Reordering notes by drag (keyboard and menu stay)
4. Drawings as full pages (blocks inside notes stay)
5. The second server and Redis. The code stays single-server and the README says so.

## Phase 1. Notes that work offline (weeks 4 to 7)

| Week | Work | Check you can run |
| --- | --- | --- |
| **4** | Repository, Compose, migrations, sign-in. Design tokens, sidebar, note list. Local store. Basic editor. Create, nest, move and delete notes. No sync yet. | Turn on airplane mode after sign-in. Create notes, write, close and reopen the tab. Everything is there. |
| **5** | All text tools and blocks except tasks, images and drawings. Toolbar, selection menu, `/` menu, handles, shortcuts, paste. Covers, icons, fonts. | Go through the list in [writing.md](writing.md), with mouse and with keyboard only. |
| **6** | Sync server, sync client, acknowledgements, catch-up, sync status, role checks. | Two browsers, one note. Stop the server, type in both, start it. Both match and say "Synced". |
| **7** | Service worker so the app opens offline. Compaction. Background sync. Version check. 50-client script. Accessibility and design pass. | `pnpm sim` prints its results. Reload while offline works (with `pnpm preview`). `pnpm sim --storage` shows size before and after. |

**Done when:** two browsers edit one note, one goes offline, reloads, edits, rejoins, and nothing is lost.

**Decision at the end of week 6:** if two browsers do not stay in step, switch to Hocuspocus.

## Phase 2. Tasks and reminders (weeks 8 and 9)

| Week | Work | Check you can run |
| --- | --- | --- |
| **8** | Task blocks, due dates, time zones. Tasks screen and Home, also offline. Two-date conflict. | Two offline browsers set different dates for one task. After reconnecting both show both dates. Choose one, both agree. |
| **9** | Worker, scheduler, push, Reminders screen, devices, late reminders. iPhone steps. | Go offline, set a reminder 3 minutes ahead, reconnect, close the tab. One notification at the right time. Repeat with two workers: still one. |

**Done when:** a reminder set while offline fires on time once the device has synced.

## Phase 3. Drawings, images and presence (weeks 10 to 12)

| Week | Work | Check you can run |
| --- | --- | --- |
| **10** | Who is here, live cursors in text. Drawing model, draw and move the four element types, as a page and as a block. | Two browsers move shapes on one canvas and see each other's cursors. |
| **11** | Canvas select, resize, style, order, undo, keyboard. Second server with Redis. | `pnpm sim --servers 2`. Stop Redis during the run. It still ends equal. |
| **12** | Images: offline adding, upload, resizing, alt text, cleanup. Design and accessibility pass. | Add a photo offline, reconnect, see it in the other browser. Download it: no location data. |

**Done when:** two people draw on one canvas and see each other's cursors.

**Decision at the end of week 10:** if two people cannot move shapes together, embed Excalidraw.

## Phase 4. Teams, sharing and blog (weeks 13 to 15)

| Week | Work | Check you can run |
| --- | --- | --- |
| **13** | Sharing one note: dialog, invite links, Shared with me, role changes during a session, saving refused edits as your own note. | Join by link as a viewer. Send an edit with the supplied script: refused. Make an editor a viewer while they are offline and typing: they are offered their own copy. |
| **14** | Team workspaces: create, invite, roles, overview, team tasks, assigning people, moving notes to a team, leaving. | Invite a second account to a team. It gets the team's notes and an assigned task with a reminder. Remove it: the notes close and are gone from that browser. |
| **15** | Blog screen, publish, republish, unpublish, post page. README with measurements and trade-offs. Final run of all proofs. | Publish, edit the note, reload the post: unchanged. Republish: changed. Works with JavaScript off. |

**Done when:** a viewer cannot change a note, a removed team member loses access at once, and a post stays the same until republished.

**After that:** we choose a free way to go online. It is not in the twelve weeks.

## At the end of each phase

I run all tests and the app, look at each new screen at 390, 768 and 1280 px in both themes, and give you: what works, what does not, the measurements, and how to try it. Then I stop until you have reviewed it.

## What I need from you

| When | What |
| --- | --- |
| Before week 4 | Approve this plan. Create the empty repository, `folio`. |
| Week 4 | Docker Desktop or similar on your Mac. Google and GitHub OAuth apps (free). Development sign-in works until then. |
| Week 9 | An iPhone for ten minutes, if you have one |
