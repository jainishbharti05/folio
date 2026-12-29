# Risks and open questions

## Risks, most serious first

| # | Risk | Chance | Effect | What I do about it |
| --- | --- | --- | --- | --- |
| 1 | **An edit is lost without anyone noticing.** The product's promise would be false. | Low to medium | Very high | Acknowledge only after commit, property tests, compaction race test, equality check that includes deletions |
| 2 | **Phase 3 is too big**: canvas, presence, two servers, images | Medium to high | High | Weekly checks, Excalidraw as a way back at the end of week 10, cut list |
| 3 | **The scope keeps growing.** Teams, richer formatting and a new look added about two weeks. | High | High | The plan is now 12 weeks. New ideas go on a list for after phase 4 unless something else leaves. |
| 4 | **Our own sync server takes longer than two weeks** | Medium | High | Hocuspocus as a way back at the end of week 6 |
| 5 | **Browser storage is cleared before a sync.** Those edits are gone. | Low | High | Ask for persistent storage, show unsynced pages, keep the time short. It cannot be ruled out, and the README says so. |
| 6 | **An old app version damages a newer page** | Low | High | Check before opening, tested with an invented future version |
| 7 | **Editor details eat time**: undo with other people editing, pasting, moving tasks, phone keyboards | High | Medium | Use Tiptap's behavior unless it breaks something. Fixed list of block types. |
| 8 | **iPhone push** cannot be fully tested on a computer | Medium | Medium | Ten-minute check in week 9. Otherwise listed as untested. |
| 9 | **Large pages are slow on phones** | Medium | Medium | Measure in week 7 with a 5,000-word page on a slowed-down CPU |
| 10 | **Running only locally makes the portfolio harder to show** | High | Medium | README with a recording and measurements, one-command start. Free hosting discussed at the end. |
| 11 | **A library changes or stops** | Low | Medium | Exact versions. Yjs and Tiptap are the only two that would be hard to replace. |

## Open questions

None stops you from approving. I use the default unless you say otherwise.

| # | Question | Default |
| --- | --- | --- |
| 1 | Do you want to write any part yourself? | No, I write and you review |
| 2 | Our own canvas, or Excalidraw? ([comparison](media-and-drawings.md#drawings-my-recommendation)) | Our own |
| 3 | Reminder time for tasks with a day but no time | 09:00 |
| 4 | Show your display name on public posts? | Yes |
| 5 | A small Settings page was not in the brief | Included |
| 6 | A public page that lists all your posts, like a blog front page? | Not included. Each post has its own address. About half a day if you want it. |
| 7 | Simple tables inside notes? You cut tables in the brief. | Added on 30 December, because you asked for them |

## Block types

The list in [writing.md](writing.md) is fixed, to keep risk 7 small.

## Where the brief contradicted itself

| In the brief | Resolved |
| --- | --- |
| Two people in phases 1 and 3, sharing in phase 4 | Roles in phase 1, screens in phase 4 |
| "Marked as sent once" and "one per device" | One delivery record per device |
| The app works offline, but the service worker appears only for push | Service worker in phase 1 |
| Mobile apps are cut, but iPhone reminders need an installed site | An installable website, not an app from a store |
