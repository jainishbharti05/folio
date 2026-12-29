import { personSchema } from '@folio/protocol';
import type { Presence } from '@folio/sync-client';
import { Extension } from '@tiptap/core';
import { yCursorPlugin } from '@tiptap/y-tiptap';
import { personColor } from '../../../presence/person-color';

/** Shows where others are in the text, and tells them where this person is. */
export const OtherCursors = Extension.create<{ presence: Presence }>({
  name: 'otherCursors',
  // After the collaboration extension, whose state the plugin reads.
  priority: 900,
  addProseMirrorPlugins() {
    const { awareness } = this.options.presence;
    return [
      yCursorPlugin(awareness, {
        cursorBuilder: createCursor,
        selectionBuilder: (user) => ({
          class: 'other-selection',
          'data-person': readPerson(user).color,
        }),
      }),
    ];
  },
});

function createCursor(user: unknown): HTMLElement {
  const { name, color } = readPerson(user);
  const cursor = document.createElement('span');
  cursor.className = 'other-cursor';
  cursor.dataset['person'] = color;
  // The styles draw the name. As text it would be read, found and copied as part of the note.
  cursor.dataset['name'] = name;
  return cursor;
}

function readPerson(user: unknown) {
  const person = personSchema.safeParse(user);
  return {
    name: person.data?.name ?? 'Someone',
    color: personColor(person.data?.id ?? ''),
  };
}
