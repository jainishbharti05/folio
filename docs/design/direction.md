# Design direction

Open [sample.html](sample.html) in a browser. The sidebar, tasks, formatting buttons and Share work, and the dark bar switches sync state, theme and public post. It is a picture to react to, not application code, and will not be reused.

![Notes](img/notes-light-1440.png)

## What I took from other apps

I read about these from their makers and reviewers. I did not use the apps for this.

| App | What it does well | In Folio |
| --- | --- | --- |
| [Bear](https://blakecrosley.com/guides/design/bear) | Sidebar, list with first lines, and note side by side. Everything opens at once because it is local. | Same three parts, same promise |
| [Craft](https://support.craft.do/en/write-and-edit/styling) | Covers, fonts and colours make a note feel like yours | Covers, icon and font for each note |
| [Notion](https://www.notion.com/help/navigate-with-the-sidebar) | A sidebar section for each team, a handle beside each block, `/` for everything | All three |
| [Things](https://blakecrosley.com/guides/design/things) | Round checkboxes, tasks grouped by day, a mostly neutral screen | Tasks and Reminders |
| [Linear](https://linear.app/now/behind-the-latest-design-refresh) | A dimmer sidebar, few lines: "structure should be felt not seen" | The sidebar is part of the background, the note is a bright panel on it |

## What makes it Folio

A folio is a leaf of a book. Old books have patterned **endpapers** inside the cover. In Folio, every note, team and post has one.

- The app draws it from a pattern, one of six palettes and a number. No stock photos, no download, no cost, and it works offline.
- The same pattern is the note's cover, its card, its thumbnail and its mark in the sidebar. You find a note by its look before you read the title.
- On a blog it becomes the header of the post.
- Cards are rounded on the right and nearly square on the left, like a bound book.

Colour comes from the endpapers. The rest is neutral, with one green for buttons and ticks.

## Showing what is synced

Blue has one meaning: **only on this device.** Offline, the status at the top right is blue, and a small blue dot sits beside each block and note with changes that have not left. It fades when the server confirms. When everything is synced there is no blue at all, except the keyboard focus ring.

## Type

| Font | Use |
| --- | --- |
| Hanken Grotesk | Interface and note text |
| Literata | Titles, quotes and blog posts. Also the Serif choice for notes. |
| System monospace | Code, and the Mono choice |

Both fonts are open source (OFL) and served by the app: about 160 KB for Latin, upright. Italics load when used. Scripts they lack, such as Devanagari, use the system font.

| Token | Size / line | Use |
| --- | --- | --- |
| `text-small` | 13 / 20 | Dates, secondary lines |
| `text-ui` | 14 / 20 | Interface |
| `text-row` | 15 / 21 | Tasks, list titles |
| `text-note` | 16 / 27, serif 17 / 29 | Notes |
| `text-post` | 19 / 33, phone 18 / 31 | Posts |
| `text-h2` | 23 / 30 | Heading in a note |
| `text-screen` | 34 / 42 | Screen title |
| `text-title` | 40 / 46, phone 32 / 38 | Note title |
| `text-post-title` | 50 / 56, phone 36 / 42 | Post title |

## Colour

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `desk` | #ECEEEC | #121614 | Background, sidebar |
| `panel` | #FFFFFF | #1B201E | Note |
| `list` | #F7F8F7 | #171C1A | Note list, code |
| `raise` | #FFFFFF | #262D2A | Menus, dialogs |
| `ink` | #1C211F | #E8ECEA | Text |
| `ink2` | #56605C | #A2ADA8 | Secondary text |
| `hair` | #E2E6E3 | #2C3431 | Dividers |
| `control` | #7C8783 | #7F8B86 | Borders of controls |
| `green` | #1C6650 | #7CCBB0 | Main buttons, ticks, links |
| `here` | #1F6F9F | #7DBFE8 | Only on this device, focus |
| `red` | #B3352B | #FF9A8E | Overdue, errors |
| `amber` | #8A5A00 | #E9BC5E | Newer changes not published |

Highlight and text colours have their own light and dark shades. The theme follows the system until you choose one, and Settings has a way back to that.

## Space, corners, motion

- Spacing: 4, 8, 12, 16, 20, 28, 40.
- Corners: 7 to 9 for controls, 12 for callouts and drawings, 14 for the panel and menus, 18 for dialogs, book corners for cards.
- Shadows only on what floats. The panel and cards have a hairline edge.
- Touch targets of at least 44 px on phones, including the area around a checkbox.
- Motion answers an action: a tick fills in 150 ms, a card lifts 2 px, a sync dot fades in 500 ms. Nothing moves when a screen opens. All off with reduced motion.

## Words

Plain and short. Buttons say what happens: **Publish**, then "Published". Errors say what happened and what to do. No apologies, no exclamation marks.

## Components

Menus, dialogs, date fields and lists use [React Aria Components](https://www.npmjs.com/package/react-aria-components) (Apache 2.0). It brings keyboard and screen reader behavior and no look of its own. Icons are Lucide (ISC). Styling is CSS Modules on the tokens above.

## What I checked

30 combinations of screen, theme, sync state and width (390, 768, 900, 1440 px): no sideways scrolling, and axe reports no violations. I looked at 14 of them and fixed what was wrong, such as an icon hidden by the toolbar and a menu running off the screen. This does not replace testing the real app with a keyboard and a screen reader.
