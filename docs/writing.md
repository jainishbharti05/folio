# Notes and formatting

Notes, team notes, shared notes and blog posts use one editor with the same tools. Every block and mark below also renders on a public post.

## Finding notes

- **Home:** recent notes, tasks due today, next reminders.
- **Notes:** a list with title, first lines, team, date and cover, next to the open note. Filters: All, Mine, Shared. Pinned notes first.
- **Sidebar:** My notes, each team, and Shared with me, with notes nested as you arrange them.

All three work offline. Search was not in your list or the brief, so it is not planned.

## Text tools

| Tool | Shortcut or typing | Extension |
| --- | --- | --- |
| Bold, italic, underline, strikethrough | `Ctrl/Cmd` + `B`, `I`, `U`, `Shift` + `S` | StarterKit |
| Highlight, 5 colours | `Ctrl/Cmd` + `Shift` + `H` | ours, stores a colour name |
| Text colour, 6 colours | Toolbar | ours, stores a colour name |
| Link | `Ctrl/Cmd` + `K`, or paste a link on selected text | StarterKit |
| Inline code | `` `text` `` | StarterKit |
| Clear formatting | Toolbar | ours |

## Blocks

| Block | Typing | Extension |
| --- | --- | --- |
| Text | | StarterKit |
| Heading 1, 2, 3 | `#`, `##`, `###` | StarterKit |
| Bulleted and numbered list, nested with Tab | `-`, `1.` | StarterKit |
| Task with date, reminder and person | `[]` | ours, on `extension-list` |
| Quote | `>` | StarterKit |
| Callout with icon and colour | `/callout` | ours |
| Toggle, text that folds away | `/toggle` | `details` |
| Code with colours and a copy button | ```` ``` ```` | `code-block-lowlight` |
| Table of text, with rows, columns and a header row | `/table` | ours, on `extension-table` |
| Divider | `---` | StarterKit |
| Image with caption, alt text and width | paste, drop, `/image` | ours, on `image` |
| Drawing | `/drawing` | ours |
| Alignment for text and headings: left, centre, right | Toolbar | `text-align` |

All extensions are MIT on npm, checked on 29 December 2026. None comes from Tiptap's paid platform.

## Five ways to reach a tool

1. **Toolbar** at the top of the note, always visible. On phones it sits above the keyboard and scrolls sideways.
2. **Selection menu**, next to selected text, with the most used tools.
3. **`/` menu** for blocks. Typing filters it.
4. **Handle** beside a block: drag to move, click to turn into another block, duplicate, colour or delete. It needs a mouse. The "This block" menu in the toolbar and `Alt` + up / down do the same for fingers and keyboards.
5. **Shortcuts and Markdown typing**, as in the tables.

Pasting from Google Docs, Word and web pages keeps headings, lists, links, bold and images, and drops fonts and sizes.

## Undo and redo

`Ctrl/Cmd` + `Z` takes back the last step, and `Ctrl/Cmd` + `Shift` + `Z` or `Ctrl/Cmd` + `Y` does it again. The title, the text and the tasks of a note share one history, in the order things were changed. It works wherever the focus is while a note is open, such as on a tick box, a date or the toolbar. Only your own changes are taken back, never those of someone else. The history ends when you leave the note.

A drawing has a history of its own. So has every field in a dialog, where the browser takes care of it.

## The look of a note

- **Cover:** a pattern drawn by the app from a pattern, a palette and a number. It needs no image service and no download, works offline and takes a few bytes. An image can be used instead.
- **Icon** from the Lucide set.
- **Font:** Sans, Serif or Mono, for the whole note. **Text size:** normal or small. **Width:** normal or wide.

These are stored in the note, so everyone sees the same. Whether a toggle is open is not stored: each reader folds their own.

Colours are stored by name, such as `highlight: yellow`, not as a code. Each theme then uses a shade with enough contrast.

## Tables

Added on 30 December 2026, at Jainish's request. A new table is 3 by 3 with a header row. `Tab` goes to the next cell, and at the last one adds a row. The + on its bottom edge adds a row, and the + on its right edge a column. They show under the mouse, and always on a touch screen. With the cursor in a table, the first menu of the toolbar adds and deletes rows and columns. Wide tables scroll sideways by themselves on a phone.

Cells hold text with its formatting and links. Lists, tasks and other blocks stay outside, and pasted ones become lines of text. Column widths follow the text and can't be dragged. When two people change a table at once, see [ADR 17](adr/0017-tables-keep-their-gaps.md).

## Moving a block

Yjs has no "move", so moving a block deletes it and inserts a copy. Words that someone else types in that block before they receive the move can be lost or land in the block next to it. Edits anywhere else are safe.

## Left out

Databases, formulas and sorting in tables, comments and version history stay cut, as in your brief. Also not planned: templates, tags, mentions, embeds such as video, maths, columns, free choice of font or colour.
