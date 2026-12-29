# 17. Tables keep their gaps until someone changes their shape

**Status:** accepted, 2026-12-30. Tables were asked for by Jainish at the phase 2 review.

## Context

Tiptap's table is a list of rows, each a list of cells. When one person adds a column while another adds a row, the merged table has a row that is one cell short.

The library fills such gaps by itself after every change. With several people, each device fills the same gap. After syncing there is one cell too many, so each device fills the gaps in all the other rows, and so on. In a test with two editors, a 3 by 3 table was 9 columns wide after five rounds of typing, and it never stopped growing.

## Decision

The app does not fill gaps by itself. A short row is shown as it is. The gap is filled when someone adds or deletes a row or column, turns the header row on or off, or selects several cells. Those are single actions by one person, so nothing answers them.

Two people can also delete the last rows between them, which leaves a table without rows. The editor refuses a whole note because of one such block. So empty tables, rows and lists are removed before a note opens.

## Alternatives

- **Let one device do the repairs.** It would have to be chosen, and could be offline.
- **Repair on the server.** The server would need to understand the content of notes, which it does not today.
- **Store a table as a map of rows, columns and cells.** Merges would always fit, but it needs an editor for tables of our own.

## Consequences

- If a column goes in the middle while someone else adds a row, the text of that new row can be one column to the left of where it belongs. No text is lost.
- Two people who both change the shape of a table with a gap at the same moment can add one empty column too many. It can be deleted.
- Pages with tables need page schema version 4. Older versions of the app ask for an update.
