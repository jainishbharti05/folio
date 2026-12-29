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

/** The reminder to try for a new date. One that was turned off only by a past date comes back. */
export function wantedRemind({ due, remind }: TaskFields, now: number): Remind {
  const isPast = !due || due.value.at <= now;
  return remind === 'none' && isPast ? 'at-due' : remind;
}
