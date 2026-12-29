# 18. A drawing is a flat map of fields, and moves are shown before they are stored

**Status:** accepted, 2026-12-30. It fills in what [ADR 8](0008-own-small-canvas.md) left open.

## Context

The plan stored a drawing as a map of elements inside a map of drawings. The first element of a new drawing would create the inner map. If two people do that at the same time, Yjs keeps one of the two maps, and what one of them drew is gone. The due dates of tasks had the same problem.

## Decision

- All drawings of a page share one flat map. A key is `<drawingId>/<elementId>/<field>`, and each field is replaced as a whole.
- An element without a type or a box is not an element. When someone deletes an element while another person moves it, only the new box is left, so it stays deleted.
- The points of arrows and freehand lines are parts of the box, from 0 to 1. Moving or resizing writes only the box, whatever the element is.
- Each gesture is one change, stored when the mouse lets go. Until then others see it through presence, up to 20 times a second. The last live state stays for 0.8 seconds after that, because the stored change takes a little longer to arrive.
- Each open drawing has its own undo, which takes back only what was done in it here.
- A line has one thickness from start to end. The plan named `perfect-freehand` for lines that get thinner with speed. A smooth SVG path is enough for sketches, is much less data, and needs no library.

## Consequences

- Drawings in notes need page schema version 5. Older versions of the app ask for an update.
- Two people who drag the same element at the same time both see their own drag. The one that is stored last wins.
- A drag of more than 100 elements is not shown live. Others see it at the end.
