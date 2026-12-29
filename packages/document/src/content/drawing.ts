import { mergeAttributes, Node } from '@tiptap/core';
import type { DrawingElement } from '../drawing/element';
import { parseElement } from '../drawing/element';

export const DRAWING_BLOCK = 'drawing';
export const DRAWING_ID = 'drawingId';
/** The elements themselves, only while a block is on the clipboard. */
export const COPIED_ELEMENTS = 'copied';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    drawing: {
      insertDrawing: () => ReturnType;
    };
  }
}

/** A drawing in a note. The block says which one, and the elements are in the drawings map. */
export const Drawing = Node.create({
  name: DRAWING_BLOCK,
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      [DRAWING_ID]: {
        default: null,
        parseHTML: (element) => readId(element),
        renderHTML: ({ drawingId }) => ({ 'data-drawing': (drawingId as string | null) ?? '' }),
      },
      [COPIED_ELEMENTS]: {
        default: null,
        parseHTML: (element) => parseCopied(element.getAttribute('data-elements')),
        renderHTML: ({ copied }) => (copied ? { 'data-elements': JSON.stringify(copied) } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-drawing]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['figure', mergeAttributes(HTMLAttributes)];
  },

  addCommands() {
    return {
      insertDrawing:
        () =>
        ({ commands }) =>
          commands.insertContent({ type: DRAWING_BLOCK }),
    };
  },
});

function readId(element: HTMLElement): string | null {
  const id = element.getAttribute('data-drawing');
  return id === '' ? null : id;
}

/** Anything can be on the clipboard, so only what is an element gets through. */
function parseCopied(json: string | null): DrawingElement[] | null {
  if (!json) return null;
  try {
    const list: unknown = JSON.parse(json);
    if (!Array.isArray(list)) return null;
    return list.flatMap((item: { id?: unknown }) => {
      const id = typeof item.id === 'string' && !item.id.includes('/') ? item.id : null;
      const element = id ? parseElement(id, item) : null;
      return element ? [element] : [];
    });
  } catch {
    return null;
  }
}
