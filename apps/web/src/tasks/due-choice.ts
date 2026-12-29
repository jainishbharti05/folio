import { parseDate } from '@internationalized/date';
import { today, type Viewer } from '../data/task-dates';
import { createDue, dueDay, dueTime, remindAt, type Due, type Remind } from '@folio/document';
import type { TaskFields } from '@folio/document';

/** What the date picker shows. */
export interface DueChoice {
  day: string;
  /** Null for the whole day. */
  time: string | null;
  remind: Remind;
}

/** The choice as stored, in the zone the person is in now. */
export function readChoice({ due, remind }: TaskFields, zone: string): DueChoice | null {
  if (!due) return null;
  const { value } = due;
  if (value.allDay) return { day: dueDay(value), time: null, remind };
  const here = { ...value, zone };
  return { day: dueDay(here), time: dueTime(here), remind };
}

/** A reminder for a moment that is over would never come, so it is stored as none. */
export function toStored(
  { day, time, remind }: DueChoice,
  { now, zone }: { now: number; zone: string },
): { due: Due; remind: Remind } {
  const due = createDue({ day, zone, ...(time !== null && { time }) });
  const at = remindAt(due, remind);
  return { due, remind: at !== null && at <= now ? 'none' : remind };
}

const HALF_AN_HOUR_MS = 30 * 60 * 1000;

/** What a new reminder starts with: a full hour, so that the reminder itself is not too close. */
export function suggestReminder(
  { now, zone }: { now: number; zone: string },
  remind: Remind = 'at-due',
): Due {
  const first = { at: now + HALF_AN_HOUR_MS, zone, allDay: false };
  const comesBefore = first.at - (remindAt(first, remind) ?? first.at);
  const soon = { ...first, at: first.at + comesBefore };
  const hour = createDue({ day: dueDay(soon), time: `${dueTime(soon).slice(0, 2)}:00`, zone });
  return hour.at < soon.at ? { ...hour, at: hour.at + 2 * HALF_AN_HOUR_MS } : hour;
}

/** The reminder to try for a new date. One that was turned off only by a past date comes back. */
export function wantedRemind({ due, remind }: TaskFields, now: number): Remind {
  const isPast = !due || due.value.at <= now;
  return remind === 'none' && isPast ? 'at-due' : remind;
}

export const REMINDER_NAMES: Record<Remind, string> = {
  'at-due': 'At the due time',
  '1h': '1 hour before',
  '1d': '1 day before',
  none: 'None',
};

/** The days people pick most. Weeks start on Monday. */
export function quickDays(viewer: Viewer): { name: string; day: string }[] {
  const now = parseDate(today(viewer));
  const weekday = (now.toDate('UTC').getUTCDay() + 6) % 7;
  return [
    { name: 'Today', day: now.toString() },
    { name: 'Tomorrow', day: now.add({ days: 1 }).toString() },
    { name: 'Next week', day: now.add({ days: 7 - weekday }).toString() },
  ];
}

/** When the reminder of a task arrives, or null if it has none. */
export function reminderTime({ due, remind }: TaskFields): number | null {
  return due && remindAt(due.value, remind);
}
