import { expect, test } from 'vitest';
import { caretAfterChange } from '../src/features/notes/editor/caret';

// The bar marks the cursor.
test.each([
  ['text added before the cursor', 'Trip|', 'Our Trip|'],
  ['text added after the cursor', 'Trip|', 'Trip| to Hampi'],
  ['text removed before the cursor', 'Our Trip| now', 'Trip| now'],
  ['the text around the cursor is gone', 'Our Tr|ip', 'Our|'],
])('%s', (_name, before, after) => {
  const strip = (text: string) => text.replace('|', '');
  expect(caretAfterChange(strip(before), strip(after), before.indexOf('|'))).toBe(
    after.indexOf('|'),
  );
});
