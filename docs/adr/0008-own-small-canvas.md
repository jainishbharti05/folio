# 8. A small canvas of our own

Status: accepted 29 December 2026. My recommendation, your choice.

## Context

You asked for a comparison. Then you added drawings inside pages and posts. Details are in [media-and-drawings.md](../media-and-drawings.md).

## Decision

Build rectangles, arrows, freehand and text as SVG, stored in the page's Yjs document. `perfect-freehand` (MIT) shapes the strokes.

## Alternatives

- **Excalidraw** (MIT): far more tools. Its Yjs binding targets an older version, it cannot render on the server, and it looks like Excalidraw.
- **tldraw**: production needs a license key. The free one is granted case by case and shows a watermark.

## Consequences

- About a week more than embedding Excalidraw, and fewer features.
- The same function draws the canvas and the published SVG.
- **Way back:** embed Excalidraw if two people cannot move shapes together by the end of the first week of phase 3.
