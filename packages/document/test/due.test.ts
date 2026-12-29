import { describe, expect, test } from 'vitest';
import { createDue, dueDay, dueTime, remindAt } from '../src/index';

const iso = (time: number) => new Date(time).toISOString();

describe('due dates', () => {
  test('a time is an instant in the zone it was set in', () => {
    const due = createDue({ day: '2027-01-08', time: '15:00', zone: 'Asia/Kolkata' });
    expect(iso(due.at)).toBe('2027-01-08T09:30:00.000Z');
    expect(due).toMatchObject({ zone: 'Asia/Kolkata', allDay: false });
  });

  test('a day without a time counts as 09:00', () => {
    const due = createDue({ day: '2027-01-08', zone: 'Asia/Kolkata' });
    expect(iso(due.at)).toBe('2027-01-08T03:30:00.000Z');
    expect(due.allDay).toBe(true);
  });

  test('a time skipped by the clock change moves forward', () => {
    const due = createDue({ day: '2027-03-28', time: '02:30', zone: 'Europe/Berlin' });
    expect(dueTime(due)).toBe('03:30');
  });

  test('a time that happens twice is the first one', () => {
    const due = createDue({ day: '2027-10-31', time: '02:30', zone: 'Europe/Berlin' });
    expect(iso(due.at)).toBe('2027-10-31T00:30:00.000Z');
  });

  test('day and time read back in the zone they were set in', () => {
    const due = createDue({ day: '2027-01-08', time: '00:15', zone: 'Pacific/Auckland' });
    expect([dueDay(due), dueTime(due)]).toEqual(['2027-01-08', '00:15']);
  });

  test('the reminder comes at the due time, an hour or a day before it, or not at all', () => {
    const due = createDue({ day: '2027-01-08', time: '15:00', zone: 'UTC' });
    expect(remindAt(due, 'none')).toBeNull();
    expect(
      (['at-due', '1h', '1d'] as const).map((remind) => iso(remindAt(due, remind) ?? 0)),
    ).toEqual(['2027-01-08T15:00:00.000Z', '2027-01-08T14:00:00.000Z', '2027-01-07T15:00:00.000Z']);
  });
});
