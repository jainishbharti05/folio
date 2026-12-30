import type { Remind } from '@folio/document';
import type { ListedTask } from '@folio/sync-client';
import { expect, test } from 'vitest';
import { groupReminders } from '../src/features/reminders/group-reminders';

const viewer = { now: Date.parse('2027-01-08T06:00:00Z'), zone: 'Asia/Kolkata', locale: 'en-GB' };

function task(id: string, at: string, remind: Remind = 'at-due'): ListedTask {
  const value = { at: Date.parse(at), zone: 'Asia/Kolkata', allDay: false };
  const due = { id: 'a', value, by: 'asha' };
  return {
    id,
    pageId: 'p',
    workspaceId: 'w',
    isInNote: true,
    canEdit: true,
    text: id,
    done: false,
    assignee: 'asha',
    remind,
    due,
    otherDues: [],
  };
}

test('reminders to come are grouped by the day they arrive, the next one first', () => {
  const { days } = groupReminders(
    [
      task('later', '2027-01-20T09:30:00Z'),
      task('evening', '2027-01-08T13:30:00Z'),
      task('noon', '2027-01-08T07:30:00Z'),
      // Due on the 10th, but the reminder comes the day before.
      task('early', '2027-01-10T09:30:00Z', '1d'),
    ],
    viewer,
  );
  expect(
    days.map(({ name, reminders }) => [name, reminders.map(({ task: { id } }) => id)]),
  ).toEqual([
    ['Today', ['noon', 'evening']],
    ['Tomorrow', ['early']],
    ['Wed 20 Jan', ['later']],
  ]);
  expect(days[0]?.reminders[0]?.time).toBe('13:00');
});

test('past reminders are kept for a week', () => {
  const { days, past } = groupReminders(
    [
      task('yesterday', '2027-01-07T09:30:00Z'),
      task('today', '2027-01-08T05:30:00Z'),
      task('old', '2026-12-20T09:30:00Z'),
      task('silent', '2027-01-07T09:30:00Z', 'none'),
    ],
    viewer,
  );
  expect(days).toEqual([]);
  expect(past.map(({ task: { id } }) => id)).toEqual(['today', 'yesterday']);
  expect(past[1]?.time).toBe('Yesterday 15:00');
});
