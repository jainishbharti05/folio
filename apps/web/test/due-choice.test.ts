import { createDue, type Remind, type TaskFields } from '@folio/document';
import { describe, expect, test } from 'vitest';
import {
  quickDays,
  readChoice,
  suggestReminder,
  toStored,
  wantedRemind,
} from '../src/tasks/due-choice';

const zone = 'Asia/Kolkata';
const now = Date.UTC(2026, 11, 29, 9, 30);

function task(fields: Partial<TaskFields>): TaskFields {
  return { done: false, assignee: null, remind: 'at-due', due: null, otherDues: [], ...fields };
}
const dueOn = (day: string, time?: string) => ({
  id: 'a',
  by: 'asha',
  value: createDue({ day, zone, ...(time && { time }) }),
});

describe('choosing a due date', () => {
  test('a stored choice reads back the same', () => {
    const choice = { day: '2027-01-08', time: '15:00', remind: '1h' } as const;
    const { due, remind } = toStored(choice, { now, zone });
    expect(readChoice(task({ remind, due: { id: 'a', by: 'a', value: due } }), zone)).toEqual(
      choice,
    );
  });

  test('a time shows in the zone the person is in now', () => {
    const fields = task({ due: dueOn('2027-01-08', '02:00') });
    expect(readChoice(fields, 'Europe/Berlin')).toMatchObject({ day: '2027-01-07', time: '21:30' });
  });

  test('a reminder that would be in the past is turned off', () => {
    const choice = { day: '2026-12-29', time: '15:30', remind: '1h' } as const;
    expect(toStored(choice, { now, zone }).remind).toBe('none');
    expect(toStored({ ...choice, remind: 'at-due' }, { now, zone }).remind).toBe('at-due');
  });

  test('moving a past date brings the reminder back, but not one that was turned off', () => {
    expect(wantedRemind(task({ remind: 'none', due: dueOn('2026-12-28') }), now)).toBe('at-due');
    expect(wantedRemind(task({ remind: 'none', due: dueOn('2027-01-08') }), now)).toBe('none');
    expect(wantedRemind(task({ remind: '1d', due: dueOn('2026-12-28') }), now)).toBe('1d');
  });
});

describe('the time a new reminder starts with', () => {
  const at = (time: string) => readChoice(suggest(time), zone);
  const suggest = (time: string) =>
    task({ due: { id: 'a', by: '', value: suggestReminder({ now: Date.parse(time), zone }) } });

  test('is the next full hour, with at least half an hour to go', () => {
    expect(at('2027-01-08T14:10:00+05:30')).toMatchObject({ day: '2027-01-08', time: '15:00' });
    expect(at('2027-01-08T14:40:00+05:30')).toMatchObject({ day: '2027-01-08', time: '16:00' });
  });

  test('leaves room for a reminder that comes earlier', () => {
    const now = Date.parse('2027-01-08T14:10:00+05:30');
    const start = (remind: Remind) =>
      readChoice(
        task({ due: { id: 'a', by: '', value: suggestReminder({ now, zone }, remind) } }),
        zone,
      );
    expect(start('1h')).toMatchObject({ day: '2027-01-08', time: '16:00' });
    expect(start('1d')).toMatchObject({ day: '2027-01-09', time: '15:00' });
  });

  test('can be tomorrow', () => {
    expect(at('2027-01-08T23:45:00+05:30')).toMatchObject({ day: '2027-01-09', time: '01:00' });
  });
});

test('next week is the coming Monday, also on a Monday and a Sunday', () => {
  const nextWeek = (time: string) => quickDays({ now: Date.parse(time), zone }).at(-1)?.day;
  expect(nextWeek('2027-01-08T12:00:00Z')).toBe('2027-01-11');
  expect(nextWeek('2027-01-10T12:00:00Z')).toBe('2027-01-11');
  expect(nextWeek('2027-01-11T12:00:00Z')).toBe('2027-01-18');
});
