import { describe, expect, test } from 'vitest';
import { daysLeft } from '../src/features/settings/days-left';
import { formatSize } from '../src/features/settings/format-size';

const DAY = 24 * 60 * 60 * 1000;

describe('days left to restore a note', () => {
  test.each([
    ['just deleted', 0, 30],
    ['the server is a little ahead', -5_000, 30],
    ['a day and an hour ago', DAY + DAY / 24, 29],
    ['on the last day', 29.5 * DAY, 1],
    ['the worker is late', 31 * DAY, 1],
  ])('%s', (_name, passed, left) => {
    expect(daysLeft(1_000 * DAY, 1_000 * DAY + passed)).toBe(left);
  });
});

test.each([
  [1_200, 'Less than 1 MB'],
  [2_340_000, '2.3 MB'],
  [48_600_000, '49 MB'],
  [1_260_000_000, '1.3 GB'],
])('%i bytes in words', (bytes, text) => {
  expect(formatSize(bytes, 'en')).toBe(text);
});
