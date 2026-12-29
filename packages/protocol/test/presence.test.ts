import { expect, test } from 'vitest';
import { decodePresence, encodePresence, MalformedMessage, pointingSchema } from '../src/index';

const position = { type: null, tname: 'body', item: { client: 5, clock: 9 }, assoc: 0 };

test('presence survives the trip', () => {
  const entries = [
    { clientId: 4_000_000_000, clock: 3, state: { cursor: { anchor: position, head: position } } },
    { clientId: 7, clock: 1, state: null },
  ];
  expect(decodePresence(encodePresence(entries))).toEqual(entries);
});

test('bytes that are not presence are refused', () => {
  const whole = encodePresence([{ clientId: 1, clock: 1, state: { a: 'b' } }]);
  for (let length = 0; length < whole.length; length += 1) {
    expect(() => decodePresence(whole.slice(0, length))).toThrow(MalformedMessage);
  }
});

test('only what a device may say about itself is kept', () => {
  const cursor = { anchor: position, head: position };
  expect(pointingSchema.parse({ cursor, user: { id: 'x', name: 'Someone else' } })).toEqual({
    cursor,
  });
  expect(pointingSchema.safeParse({ cursor: { anchor: 'here' } }).success).toBe(false);
});
