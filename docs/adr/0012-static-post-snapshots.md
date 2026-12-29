# 12. Posts are static snapshots

Status: accepted 29 December 2026. Agree with you.

## Context

Posts must stay the same until republished, and drafts must stay private.

## Decision

The server renders HTML to a new folder for each revision, then moves a pointer. Images are copied into that folder. The server serves the files itself for now.

## Alternatives

- **Live link**: shows drafts to readers.
- **Rendering in the publisher's browser**: the server would have to trust HTML from a client.

## Consequences

- Images are stored twice while published.
- Moving to a CDN later changes where files are served, not how they are made.
