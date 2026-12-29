# 1. Tiptap 3 and Yjs 13

Status: accepted 29 December 2026. Agree with you.

## Context

The editor and the CRDT must be existing libraries. Versions and licenses checked on npm on 29 December 2026.

## Decision

Tiptap 3.35 (MIT) with Yjs 13.6 (MIT), pinned to exact versions. Tiptap's collaboration extension uses its own binding, `@tiptap/y-tiptap`, not `y-prosemirror`. Only free MIT extensions, nothing from Tiptap's paid platform. `enableContentCheck` is always on.

## Alternatives

- **Yjs 14**: still a prerelease, and Tiptap requires `^13`.
- **Automerge**: good CRDT, but less ready-made editor support, so more work here.
- **Lexical or BlockNote**: BlockNote gives a slash menu and blocks for free, but also its look and its document shape.

## Consequences

- Upgrades are deliberate. The binding decides what an unknown block does to a document, so its tests run on every upgrade.
- The slash menu and block controls are ours to build.
