import { describe, expect, test } from 'vitest';
import { formatEdited, groupByEdited } from '../src/data/format-date';

const now = new Date(2026, 11, 29, 9, 30).getTime();
const at = (...parts: [number, number, number, number, number]) => new Date(...parts).getTime();

describe('when a note was edited', () => {
  test.each([
    ['today', at(2026, 11, 29, 8, 5), '8:05', 'Today'],
    ['a few seconds ahead, because clocks differ', now + 5_000, '9:30', 'Today'],
    ['late yesterday, less than 24 hours ago', at(2026, 11, 28, 23, 59), 'Yesterday', 'This week'],
    ['this week', at(2026, 11, 24, 12, 0), 'Thursday', 'This week'],
    ['a week ago', at(2026, 11, 22, 12, 0), '22 Dec', 'Earlier'],
    ['another year', at(2025, 11, 22, 12, 0), '22 Dec 2025', 'Earlier'],
  ])('%s', (_name, time, text, group) => {
    expect(formatEdited(time, now, 'en-GB')).toBe(text);
    expect(groupByEdited(time, now)).toBe(group);
  });
});
