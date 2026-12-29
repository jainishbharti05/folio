import { fromAbsolute, parseDateTime, toTimeZone, toZoned } from '@internationalized/date';
import { z } from 'zod';

/** A task that is due on a day, without a time, counts as due at this time. */
const ALL_DAY_TIME = '09:00';

export const REMIND_CHOICES = ['none', 'at-due', '1h', '1d'] as const;
export type Remind = (typeof REMIND_CHOICES)[number];

const HOUR_MS = 60 * 60 * 1000;
const REMIND_BEFORE_MS = { 'at-due': 0, '1h': HOUR_MS, '1d': 24 * HOUR_MS };

/** The instant is fixed when it is set. The zone says which day and time the person chose. */
export interface Due {
  /** Milliseconds since 1970, in UTC. */
  at: number;
  /** IANA name, such as Asia/Kolkata. */
  zone: string;
  allDay: boolean;
}

/** The end of the year 9999. Later dates break formats and databases alike. */
const LAST_INSTANT = 253_402_300_799_999;

export const dueSchema: z.ZodType<Due> = z.object({
  at: z.int().min(0).max(LAST_INSTANT),
  zone: z.string().refine(isTimeZone),
  allDay: z.boolean(),
});

interface DueChoice {
  /** 2027-01-08 */
  day: string;
  /** 15:00. Leave it out for the whole day. */
  time?: string;
  zone: string;
}

/** Clock changes: a skipped time moves forward, and a repeated time is the first of the two. */
export function createDue({ day, time, zone }: DueChoice): Due {
  const local = parseDateTime(`${day}T${time ?? ALL_DAY_TIME}`);
  return { at: toZoned(local, zone, 'compatible').toDate().getTime(), zone, allDay: !time };
}

/** When to send the reminder, in milliseconds since 1970. */
export function remindAt(due: Due, remind: Remind): number | null {
  return remind === 'none' ? null : due.at - REMIND_BEFORE_MS[remind];
}

/** The day in the zone it was set in, as 2027-01-08. */
export function dueDay(due: Due): string {
  return localDateTime(due).slice(0, 10);
}

/** The time in the zone it was set in, as 15:00. */
export function dueTime(due: Due): string {
  return localDateTime(due).slice(11, 16);
}

function localDateTime({ at, zone }: Due): string {
  return toTimeZone(fromAbsolute(at, 'UTC'), zone).toString();
}

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
