import { expect, test } from 'vitest';
import { measureDelivery, percentile } from '../src/load/delivery';
import type { Activity } from '../src/load/messages';

/** Clients 0, 1 and 2 are the Yjs authors 10, 11 and 12. */
const activity = (parts: Partial<Activity>): Activity => ({
  authors: [0, 1, 2].map((client) => ({ client, author: client + 10 })),
  edits: [{ author: 10, clock: 5, at: 100 }],
  receipts: [],
  offline: [],
  threadLoads: [],
  bytesReceived: 0,
  bytesSent: 0,
  ...parts,
});
const receipt = (client: number, clock: number, at: number) => ({ client, author: 10, clock, at });

test('an edit has reached everyone when the slowest client has it', () => {
  const receipts = [receipt(1, 3, 105), receipt(1, 6, 120), receipt(2, 5, 180)];
  expect(measureDelivery(activity({ receipts }))).toEqual({
    edits: 1,
    lost: 0,
    toEveryone: [80],
    settledAfter: 80,
  });
});

test('an edit that one client never got is lost', () => {
  const receipts = [receipt(1, 5, 110), receipt(2, 4, 110)];
  expect(measureDelivery(activity({ receipts })).lost).toBe(1);
});

test('a client that was offline does not count as slow, but settling waits for it', () => {
  const receipts = [receipt(1, 5, 110), receipt(2, 5, 950)];
  const offline = [{ client: 2, from: 50, to: 900 }];
  const delivery = measureDelivery(activity({ receipts, offline }));
  expect(delivery).toMatchObject({ lost: 0, toEveryone: [10], settledAfter: 50 });
});

test('percentiles', () => {
  expect(percentile([1, 2, 3, 4], 0.5)).toBe(2);
  expect(percentile([1, 2, 3, 4], 0.95)).toBe(4);
  expect(percentile([], 0.5)).toBeNull();
});
