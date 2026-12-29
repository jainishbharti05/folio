import { decodePresence, encodePresence } from '@folio/protocol';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as Y from 'yjs';
import { Presence } from '../src/index';

const BEN = { id: 'ben', name: 'Ben Roy' };
const fromBen = (clock: number, state: unknown = { user: BEN }) =>
  encodePresence([{ clientId: 1, clock, state }]);
const names = (presence: Presence) => presence.getOthers().map(({ person }) => person.name);

let presence: Presence;
let sent: Uint8Array[];
const send = (message: Uint8Array) => void sent.push(message);
const lastSent = () => decodePresence(sent.at(-1) ?? new Uint8Array())[0];
beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  presence = new Presence(new Y.Doc());
});
afterEach(() => {
  presence.close();
  vi.useRealTimers();
});

test('many moves become a few messages, and the last one always arrives', () => {
  presence.connect(send);
  expect(sent).toHaveLength(1);
  for (let clock = 1; clock <= 40; clock += 1) {
    const place = { type: null, item: { client: 1, clock } };
    presence.point({ cursor: { anchor: place, head: place } });
    vi.advanceTimersByTime(5);
  }
  vi.advanceTimersByTime(100);
  expect(sent.length).toBeLessThanOrEqual(6);
  expect(lastSent()?.state).toMatchObject({ cursor: { head: { item: { clock: 40 } } } });
});

test('without a connection nobody is here, and everyone is back after it returns', () => {
  presence.connect(send);
  presence.receive(fromBen(3));
  expect(names(presence)).toEqual(['Ben Roy']);
  presence.disconnect();
  expect(names(presence)).toEqual([]);
  presence.connect(send);
  // Ben has not moved, so his clock is still the same.
  presence.receive(fromBen(3));
  expect(names(presence)).toEqual(['Ben Roy']);
  presence.receive(fromBen(3, null));
  expect(names(presence)).toEqual([]);
});

test('coming back counts as newer than the news that this tab left', () => {
  presence.connect(send);
  const before = lastSent()?.clock ?? 0;
  presence.disconnect();
  presence.connect(send);
  expect(lastSent()?.clock).toBeGreaterThan(before);
});

test('a hidden tab is not here', () => {
  presence.connect(send);
  vi.advanceTimersByTime(100);
  presence.setVisible(false);
  expect(lastSent()?.state).toBeNull();
  vi.advanceTimersByTime(100);
  presence.setVisible(true);
  expect(lastSent()?.state).toEqual({});
});
