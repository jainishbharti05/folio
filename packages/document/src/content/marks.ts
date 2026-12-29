import { Mark, mergeAttributes } from '@tiptap/core';
import {
  HIGHLIGHT_COLORS,
  oneOf,
  TEXT_COLORS,
  type HighlightColor,
  type TextColor,
} from './colors';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    highlight: {
      setHighlight: (color: HighlightColor) => ReturnType;
      /** Yellow, or no highlight if there is one. */
      toggleHighlight: () => ReturnType;
      unsetHighlight: () => ReturnType;
    };
    textColor: {
      setTextColor: (color: TextColor) => ReturnType;
      unsetTextColor: () => ReturnType;
    };
  }
}

/** Tiptap's own highlight stores a CSS colour. This one stores a name. */
export const Highlight = Mark.create({
  name: 'highlight',

  addAttributes() {
    return {
      color: {
        default: 'yellow',
        parseHTML: (element) =>
          oneOf(HIGHLIGHT_COLORS, element.getAttribute('data-highlight')) ?? 'yellow',
        renderHTML: ({ color }) => ({ 'data-highlight': color as HighlightColor }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'mark' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['mark', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setHighlight:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      toggleHighlight:
        () =>
        ({ commands, editor }) =>
          editor.isActive(this.name) ? commands.unsetHighlight() : commands.setHighlight('yellow'),
      unsetHighlight:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Shift-h': () => this.editor.commands.toggleHighlight(),
    };
  },
});

export const ColoredText = Mark.create({
  name: 'textColor',

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => oneOf(TEXT_COLORS, element.getAttribute('data-text-color')),
        renderHTML: ({ color }) => ({ 'data-text-color': color as TextColor }),
      },
    };
  },

  parseHTML() {
    return TEXT_COLORS.map((color) => ({ tag: `span[data-text-color="${color}"]` }));
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setTextColor:
        (color) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      unsetTextColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});
