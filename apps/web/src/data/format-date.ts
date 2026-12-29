const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(time: number): number {
  return new Date(time).setHours(0, 0, 0, 0);
}

/** Whole days between two moments on this device's calendar. Rounds over 23 and 25 hour days. */
function daysBetween(earlier: number, later: number): number {
  return Math.round((startOfDay(later) - startOfDay(earlier)) / DAY_MS);
}

/** A time today, then "Yesterday", a weekday within the week, and a date before that. */
export function formatEdited(time: number, now: number, locale?: string): string {
  const days = daysBetween(time, now);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options).format(time);

  if (days <= 0) return format({ hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  if (days < 7) return format({ weekday: 'long' });
  const sameYear = new Date(time).getFullYear() === new Date(now).getFullYear();
  return format({ day: 'numeric', month: 'short', ...(!sameYear && { year: 'numeric' }) });
}

export type EditedGroup = 'Today' | 'This week' | 'Earlier';

export function groupByEdited(time: number, now: number): EditedGroup {
  const days = daysBetween(time, now);
  if (days <= 0) return 'Today';
  return days < 7 ? 'This week' : 'Earlier';
}
