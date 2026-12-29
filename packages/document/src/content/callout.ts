import { mergeAttributes, Node } from '@tiptap/core';
import { oneOf } from './colors';

export const CALLOUT_TONES = ['green', 'yellow', 'pink', 'violet', 'plain'] as const;
export type CalloutTone = (typeof CALLOUT_TONES)[number];

/** Lucide icon names, like the note icons. */
export const CALLOUT_ICONS = ['lightbulb', 'info', 'triangle-alert', 'star', 'pin'] as const;
export type CalloutIcon = (typeof CALLOUT_ICONS)[number];

export interface CalloutAttributes {
  tone: CalloutTone;
  icon: CalloutIcon;
}

const DEFAULTS: CalloutAttributes = { tone: 'green', icon: 'lightbulb' };

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Puts the selected blocks into a callout, or takes them out of one. */
      toggleCallout: () => ReturnType;
    };
  }
}

/** A box that makes a few blocks stand out. */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      tone: {
        default: DEFAULTS.tone,
        parseHTML: (element) =>
          oneOf(CALLOUT_TONES, element.getAttribute('data-tone')) ?? DEFAULTS.tone,
        renderHTML: ({ tone }) => ({ 'data-tone': tone as CalloutTone }),
      },
      icon: {
        default: DEFAULTS.icon,
        parseHTML: (element) =>
          oneOf(CALLOUT_ICONS, element.getAttribute('data-icon')) ?? DEFAULTS.icon,
        renderHTML: ({ icon }) => ({ 'data-icon': icon as CalloutIcon }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'aside[data-callout]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['aside', mergeAttributes({ 'data-callout': '' }, HTMLAttributes), 0];
  },

  addCommands() {
    return {
      toggleCallout:
        () =>
        ({ commands }) =>
          commands.toggleWrap(this.name),
    };
  },
});
