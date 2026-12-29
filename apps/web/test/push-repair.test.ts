import { expect, test } from 'vitest';
import { chooseRepair } from '../src/push/repair';

const known = { id: 'one', endpoint: 'https://push/1' };

test('a browser that never turned reminders on is left alone', () => {
  expect(chooseRepair(null, null, [])).toBe('nothing');
});

test('a device that the server knows is fine', () => {
  expect(chooseRepair(known, known.endpoint, ['one', 'two'])).toBe('nothing');
});

test('a browser that replaced or lost its address is registered again', () => {
  expect(chooseRepair(known, 'https://push/2', ['one'])).toBe('register');
  expect(chooseRepair(known, null, ['one'])).toBe('register');
  expect(chooseRepair(known, null, [])).toBe('register');
});

test('a device that was removed from another one stays removed', () => {
  expect(chooseRepair(known, known.endpoint, ['two'])).toBe('forget');
});

test('an address without a memory of it, after the site data was cleared, is dropped', () => {
  expect(chooseRepair(null, 'https://push/1', [])).toBe('forget');
});
