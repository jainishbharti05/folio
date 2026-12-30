# 22. Posts are rendered by a small function of our own

**Status:** accepted, 2026-12-30. Changes the plan, which named Tiptap's static renderer.

## Context

A post is a page on the open web, made from content that people wrote. Whatever someone manages to put into a document must not run in a reader's browser. The server makes the page from the Yjs document.

I read the source of `@tiptap/static-renderer` 3.35.3 (MIT). It escapes text and attributes. It also needs React next to it, takes a ProseMirror document rather than a Yjs one, and renders every attribute that an extension declares.

## Decision

`apps/server/src/blog/render-body.ts` walks the Yjs body and writes HTML. It has one entry for each block and each mark that a post may contain.

- A block or mark that isn't listed is left out.
- Attributes are one of a few known values, a number within limits, or a link that starts with `https:`, `http:`, `mailto:` or `tel:`.
- All markup is made by two functions, `html` and `text`. Both escape, and the type `Html` keeps plain strings out.
- The page also forbids scripts with `Content-Security-Policy`.

## Alternatives

- **Tiptap's static renderer.** Most blocks here are our own: tasks and drawings take their data from other parts of the document, and code needs colours. Each would need its own function anyway, and what remains is short.
- **Render in the publisher's browser.** The server would have to trust HTML from a client.
- **Run the editor on the server with a stand-in for the browser.** Slow, and a lot of code to trust.

## Consequences

- A new block needs an entry here, or posts leave it out. The looks test publishes a note with every kind.
- The styles are shared with the editor (`packages/document/src/styles`), so a post can't drift away from the note.
- Links into the app are written as plain text, because readers can't open them.
