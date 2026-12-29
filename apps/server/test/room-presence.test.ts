import { decodePresence, encodePresence, MalformedMessage } from '@folio/protocol';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { RoomMember } from '../src/sync/room-member';
import { RoomPresence } from '../src/sync/room-presence';

const PAGE = '3f0c1f6e-3c1e-4b7a-9d3a-0a2c5b1f7e10';
const ASHA = { id: 'asha', name: 'Asha Rao' };
const BEN = { id: 'ben', name: 'Ben Roy' };

let members: Set<RoomMember>;
let room: RoomPresence;
beforeEach(() => {
  vi.useFakeTimers();
  members = new Set();
  room = new RoomPresence(PAGE, members);
});
afterEach(() => vi.useRealTimers());

function enter() {
  const received: ReturnType<typeof decodePresence>[] = [];
  const member: RoomMember = {
    schemaVersion: 1,
    send: (message) => {
      if (message.type === 'presence') received.push(decodePresence(message.presence));
    },
    reconnect: vi.fn(),
    leftBehind: vi.fn(),
  };
  members.add(member);
  return { member, received };
}

const point = (clientId: number, clock: number, state: unknown = {}) =>
  encodePresence([{ clientId, clock, state }]);
const share = () => vi.advanceTimersByTime(50);

test('everyone hears what others do, in one message for all that is new', () => {
  const [asha, ben, reader] = [enter(), enter(), enter()];
  room.show(asha.member, ASHA, point(1, 1));
  room.show(asha.member, ASHA, point(1, 2));
  room.show(ben.member, BEN, point(2, 1));
  share();
  const fromAsha = { clientId: 1, clock: 2, state: { user: ASHA } };
  const fromBen = { clientId: 2, clock: 1, state: { user: BEN } };
  expect(asha.received).toEqual([[fromAsha, fromBen]]);
  expect(reader.received).toEqual([[fromAsha, fromBen]]);
  // Ben also heard who is here when he came in.
  expect(ben.received).toHaveLength(2);

  room.show(asha.member, ASHA, point(1, 3));
  share();
  expect(asha.received).toHaveLength(1);
  expect(ben.received).toHaveLength(3);
});

test('nobody can pose as someone else or speak for them', () => {
  const [asha, ben] = [enter(), enter()];
  room.show(asha.member, ASHA, point(1, 1, { user: BEN }));
  room.show(ben.member, BEN, point(1, 5, null));
  share();
  expect(ben.received).toEqual([[{ clientId: 1, clock: 1, state: { user: ASHA } }]]);
  const forTwo = encodePresence([
    { clientId: 2, clock: 1, state: {} },
    { clientId: 3, clock: 1, state: {} },
  ]);
  expect(() => room.show(ben.member, BEN, forTwo)).toThrow(MalformedMessage);
});

test('someone who leaves disappears, also for those who come later', () => {
  const [asha, ben] = [enter(), enter()];
  room.show(asha.member, ASHA, point(1, 4));
  share();
  members.delete(asha.member);
  room.leave(asha.member);
  share();
  expect(ben.received.at(-1)).toEqual([{ clientId: 1, clock: 4, state: null }]);
  const late = enter();
  room.show(late.member, BEN, point(3, 1));
  expect(late.received).toEqual([]);
});

test('a tab that is back before its old connection ended stays', () => {
  const [before, ben] = [enter(), enter()];
  room.show(before.member, ASHA, point(1, 4));
  const after = enter();
  room.show(after.member, ASHA, point(1, 5));
  room.leave(before.member);
  share();
  expect(ben.received).toEqual([[{ clientId: 1, clock: 5, state: { user: ASHA } }]]);
});
