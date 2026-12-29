import { createDue } from '@folio/document';
import { describe, expect, test } from 'vitest';
import { formatDue, groupByDue, isOverdue } from '../src/data/task-dates';

const zone = 'Asia/Kolkata';
/** Tuesday 29 December 2026, 15:00 in Kolkata. */
const now = Date.UTC(2026, 11, 29, 9, 30);
const viewer = { now, zone, locale: 'en-GB' };
const due = (day: string, time?: string) => createDue({ day, zone, ...(time && { time }) });

describe('due dates in words', () => {
  test.each([
    ['earlier today', due('2026-12-29', '14:00'), 'Today 14:00', 'Overdue'],
    ['later today', due('2026-12-29', '18:00'), 'Today 18:00', 'Today'],
    ['all of today, also after 09:00', due('2026-12-29'), 'Today', 'Today'],
    ['yesterday', due('2026-12-28'), 'Yesterday', 'Overdue'],
    ['tomorrow', due('2026-12-30'), 'Tomorrow', 'This week'],
    ['the end of this week', due('2027-01-03'), 'Sun 3 Jan', 'This week'],
    ['the start of next week', due('2027-01-04'), 'Mon 4 Jan', 'Next week'],
    ['the end of next week', due('2027-01-10'), 'Sun 10 Jan', 'Next week'],
    ['after that', due('2027-01-11', '08:00'), 'Mon 11 Jan 8:00', 'Later'],
    ['more than half a year away', due('2027-08-02'), 'Mon, 2 Aug 2027', 'Later'],
  ])('%s', (_name, value, text, group) => {
    expect(formatDue(value, viewer)).toBe(text);
    expect(groupByDue(value, viewer)).toBe(group);
    expect(isOverdue(value, viewer)).toBe(group === 'Overdue');
  });

  test('a task without a date has its own group', () => {
    expect(groupByDue(null, viewer)).toBe('No date');
  });

  test('a time shows in the zone you are in', () => {
    const berlin = { ...viewer, zone: 'Europe/Berlin' };
    expect(formatDue(due('2026-12-29', '18:00'), berlin)).toBe('Today 13:30');
  });

  test('a whole day stays that day in any zone', () => {
    const losAngeles = { ...viewer, zone: 'America/Los_Angeles' };
    expect(formatDue(due('2026-12-30'), losAngeles)).toBe('Tomorrow');
  });
});
