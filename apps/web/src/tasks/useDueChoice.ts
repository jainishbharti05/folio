import type { Due, Remind, TaskFields } from '@folio/document';
import { useState } from 'react';
import { today, type Viewer } from '../data/task-dates';
import { readChoice, suggestReminder, toStored, wantedRemind, type DueChoice } from './due-choice';

/** Both change together, because a date in the past also turns the reminder off. */
export interface DueChange {
  due: Due | null;
  remind: Remind;
}

export interface DueChoices {
  /** Null while there is no date. */
  choice: DueChoice | null;
  /** The reminder can't come, because its time has passed. */
  isTooLate: boolean;
  /** Without a date, a reminder brings one with it. Anything else starts from today. */
  choose: (change: Partial<DueChoice>) => void;
  removeDate: () => void;
}

/** What someone chose for a task, for every form that lets them change it. */
export function useDueChoice(
  task: TaskFields,
  viewer: Viewer,
  onChange: (change: DueChange) => void,
  /** The reminder that comes with the first date. */
  firstRemind: Remind = 'at-due',
): DueChoices {
  // Remembered while the date is in the past, when no reminder can be stored.
  const [wanted, setWanted] = useState(() =>
    task.due ? wantedRemind(task, viewer.now) : firstRemind,
  );
  const choice = readChoice(task, viewer.zone);
  return {
    choice,
    isTooLate: choice?.remind === 'none' && wanted !== 'none',
    choose: (change) => {
      if (change.remind) setWanted(change.remind);
      if (!choice && change.remind) {
        onChange({ due: suggestReminder(viewer, change.remind), remind: change.remind });
        return;
      }
      const next = { day: today(viewer), time: null, ...choice, remind: wanted, ...change };
      onChange(toStored(next, viewer));
    },
    removeDate: () => {
      setWanted(firstRemind);
      onChange({ due: null, remind: firstRemind });
    },
  };
}
