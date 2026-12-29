import type { Extensions } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';

/** The blocks and marks a page may contain. Adding one means raising SCHEMA_VERSION. */
export function contentExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, defaultProtocol: 'https' },
      // Yjs keeps its own history, which leaves other people's edits alone.
      undoRedo: false,
    }),
  ];
}
