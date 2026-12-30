import { expect, test } from 'vitest';
import { readUndoKey } from '../src/features/notes/history';

const plain = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };

test.each([
  ['Cmd + Z', { key: 'z', metaKey: true }, 'undo'],
  ['Ctrl + Z', { key: 'z', ctrlKey: true }, 'undo'],
  ['Cmd + Shift + Z', { key: 'Z', metaKey: true, shiftKey: true }, 'redo'],
  ['Ctrl + Y', { key: 'y', ctrlKey: true }, 'redo'],
  ['Z with Caps Lock', { key: 'Z', metaKey: true }, 'undo'],
  ['a plain Z', { key: 'z' }, null],
  ['Ctrl + Alt + Z', { key: 'z', ctrlKey: true, altKey: true }, null],
  ['Cmd + A', { key: 'a', metaKey: true }, null],
])('%s', (_, key, direction) => {
  expect(readUndoKey({ ...plain, ...key })).toBe(direction);
});
