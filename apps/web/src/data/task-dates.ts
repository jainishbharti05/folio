import { dueDay, type Due } from '@folio/document';

/** Who is looking, and when. Dates read differently for people in other places. */
export interface Viewer {
  now: number;
  /** IANA name of the zone the device is in. */
  zone: string;
  locale?: string;
}

export const DUE_GROUPS = [
  'Overdue',
  'Today',
  'This week',
  'Next week',
  'Later',
  'No date',
] as const;
export type DueGroup = (typeof DUE_GROUPS)[number];

const DAY_MS = 24 * 60 * 60 * 1000;
/** Closer dates are clear without their year, also just after New Year. */
const DAYS_WITHOUT_YEAR = 180;

/** "Today 15:00", "Tomorrow" or "Fri 8 Jan". The time is in the viewer's zone. */
export function formatDue(due: Due, viewer: Viewer): string {
  const day = formatDay(dayOfDue(due, viewer), viewer);
  if (due.allDay) return day;
  return `${day} ${formatTime(due.at, viewer)}`;
}

/** "today 15:00", for the middle of a sentence. */
export function inSentence(due: string): string {
  return due.replace(/^(Today|Tomorrow|Yesterday)/, (day) => day.toLowerCase());
}

export function formatTime(at: number, viewer: Viewer): string {
  return new Intl.DateTimeFormat(viewer.locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: viewer.zone,
  }).format(at);
}

/** A task for a whole day is not late until that day is over. */
export function isOverdue(due: Due, viewer: Viewer): boolean {
  return due.allDay ? daysUntil(dayOfDue(due, viewer), viewer) < 0 : due.at < viewer.now;
}

/** Weeks start on Monday. */
export function groupByDue(due: Due | null, viewer: Viewer): DueGroup {
  if (!due) return 'No date';
  if (isOverdue(due, viewer)) return 'Overdue';
  const days = daysUntil(dayOfDue(due, viewer), viewer);
  if (days <= 0) return 'Today';
  const daysLeftInWeek = 6 - ((new Date(today(viewer)).getUTCDay() + 6) % 7);
  if (days <= daysLeftInWeek) return 'This week';
  return days <= daysLeftInWeek + 7 ? 'Next week' : 'Later';
}

/** Today in the viewer's zone, as 2027-01-08. */
export function today({ now, zone }: Viewer): string {
  return dueDay({ at: now, zone, allDay: false });
}

/** A whole day stays the day that was chosen. A time can be another day somewhere else. */
function dayOfDue(due: Due, { zone }: Viewer): string {
  return dueDay(due.allDay ? due : { ...due, zone });
}

function formatDay(day: string, viewer: Viewer): string {
  const days = daysUntil(day, viewer);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return new Intl.DateTimeFormat(viewer.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(Math.abs(days) > DAYS_WITHOUT_YEAR && { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(day));
}

/** Both days are read as midnight UTC, so clock changes don't count. */
function daysUntil(day: string, viewer: Viewer): number {
  return (Date.parse(day) - Date.parse(today(viewer))) / DAY_MS;
}
