import { remindAt } from '@folio/document';
import type { ListedTask } from '@folio/sync-client';
import { formatDue, formatTime, type Viewer } from '../../data/task-dates';

export interface Reminder {
  task: ListedTask;
  at: number;
  /** "15:00", or with the day where no heading says it. */
  time: string;
}

export interface Reminders {
  /** What is still to come, by the day it arrives. */
  days: { name: string; reminders: Reminder[] }[];
  /** From the last week, newest first. */
  past: Reminder[];
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Leave done tasks out before. Their reminders were cancelled. */
export function groupReminders(tasks: readonly ListedTask[], viewer: Viewer): Reminders {
  const all = tasks
    .flatMap((task) => {
      const at = task.due && remindAt(task.due.value, task.remind);
      return at === null ? [] : [{ task, at }];
    })
    .sort((a, b) => a.at - b.at);
  const coming = all.filter(({ at }) => at > viewer.now);
  const past = all.filter(({ at }) => at <= viewer.now && at > viewer.now - WEEK_MS);

  const byDay = Map.groupBy(coming, ({ at }) =>
    formatDue({ at, zone: viewer.zone, allDay: true }, viewer),
  );
  return {
    days: [...byDay].map(([name, reminders]) => ({
      name,
      reminders: reminders.map((one) => ({ ...one, time: formatTime(one.at, viewer) })),
    })),
    past: past.reverse().map((one) => ({
      ...one,
      time: formatDue({ at: one.at, zone: viewer.zone, allDay: false }, viewer),
    })),
  };
}
