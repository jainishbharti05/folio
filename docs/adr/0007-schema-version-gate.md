# 7. Check the schema version before opening the editor

Status: accepted 29 December 2026. Disagree with you.

## Context

The brief stores the version in the document and has the server reject updates. I tested what an old client does. Opening a page with an unknown block deleted that block from the shared document at once. Offline, no server is there to stop it, and the deletion is sent later as a normal edit.

## Decision

The version is in the page row, copied to the device. The client checks it before connecting the editor to the document. The server checks too. Tiptap's content check is a second guard.

## Alternatives

- **Server only**: too late, as shown.
- **Version inside the document**: an old client can overwrite it, and it cannot be read before loading.
- **Keep unknown blocks as placeholders**: friendlier, and more work in the binding. A good later step.

## Consequences

- Every new block type raises the version.
- A test with an invented future version runs from phase 1, so the screen is proven before it is needed.
