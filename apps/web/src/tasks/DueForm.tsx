import { createDue, type Remind, type TaskFields } from '@folio/document';
import { Bell, CalendarDays } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { formatDue, formatTime, inSentence, today, type Viewer } from '../data/task-dates';
import { Choices } from '../design/Choices';
import choiceStyles from '../design/Choices.module.css';
import { quickDays, reminderTime, REMINDER_NAMES } from './due-choice';
import { DueConflict } from './DueConflict';
import styles from './DueForm.module.css';
import { DueTimeField, TimeInput } from './DueTimeField';
import { MonthCalendar } from './MonthCalendar';
import { useDueChoice, type DueChange } from './useDueChoice';

const NO_DATE = 'none';
const NO_TIME = 'none';
const REMINDS: readonly Remind[] = ['at-due', '1h', '1d'];

interface DueFormProps {
  task: TaskFields;
  viewer: Viewer;
  /** A reminder without a date, or without a reminder, would not be one. */
  isRequired: boolean;
  onChange: (change: DueChange) => void;
}

/** Date, time and reminder, which all start empty unless required, with every option in sight. `DuePicker` is the small one for lists. */
export function DueForm({ task, viewer, isRequired, onChange }: DueFormProps) {
  const { choice, isTooLate, choose, removeDate } = useDueChoice(
    task,
    viewer,
    onChange,
    isRequired ? 'at-due' : 'none',
  );
  const id = useId();
  const days = quickDays(viewer)
    .map(({ name, day }) => ({ id: day, name }))
    // On a Sunday, next week starts tomorrow.
    .filter(({ id: day }, index, all) => all.findIndex((other) => other.id === day) === index);
  const day = choice?.day ?? null;
  const time = choice?.time ?? null;
  const isOtherDay = day !== null && !days.some((quick) => quick.id === day);
  const arrives = reminderTime(task);
  const reminds: readonly Remind[] = isRequired ? REMINDS : ['none', ...REMINDS];

  return (
    <div className={styles.form}>
      {task.due && task.otherDues.length > 0 && (
        <DueConflict
          entries={[task.due, ...task.otherDues]}
          viewer={viewer}
          onChoose={(due) => onChange({ due, remind: task.remind })}
        />
      )}
      <Row id={`${id}-date`} name="Date">
        <Choices
          labelledBy={`${id}-date`}
          options={isRequired ? days : [{ id: NO_DATE, name: 'No date' }, ...days]}
          value={isOtherDay ? null : (day ?? NO_DATE)}
          onChange={(next) => (next === NO_DATE ? removeDate() : choose({ day: next }))}
        />
        <DialogTrigger>
          <Button className={choiceStyles.choice ?? ''} data-selected={isOtherDay || undefined}>
            <CalendarDays size={16} aria-hidden />
            {isOtherDay ? formatDue(createDue({ day, zone: viewer.zone }), viewer) : 'Pick a date'}
          </Button>
          <Popover className={styles.popover ?? ''}>
            <Dialog aria-label="Pick a date" className={styles.calendar ?? ''}>
              {({ close }) => (
                <MonthCalendar
                  day={day}
                  today={today(viewer)}
                  onChange={(next) => {
                    choose({ day: next });
                    close();
                  }}
                />
              )}
            </Dialog>
          </Popover>
        </DialogTrigger>
      </Row>
      {isRequired ? (
        <DueTimeField time={time} onChange={(next) => choose({ time: next })} />
      ) : (
        <Row id={`${id}-time`} name="Time">
          <Choices
            labelledBy={`${id}-time`}
            options={[{ id: NO_TIME, name: 'No time' }]}
            value={time === null ? NO_TIME : null}
            onChange={() => choose({ time: null })}
          />
          <TimeInput
            labelledBy={`${id}-time`}
            time={time}
            onChange={(next) => choose({ time: next })}
          />
        </Row>
      )}
      <Row id={`${id}-reminder`} name="Reminder">
        <Choices
          labelledBy={`${id}-reminder`}
          options={reminds.map((remind) => ({ id: remind, name: REMINDER_NAMES[remind] }))}
          value={isRequired && isTooLate ? null : (choice?.remind ?? 'none')}
          onChange={(remind) => choose({ remind })}
        />
      </Row>
      <p className={styles.result} role="status">
        {arrives !== null && (
          <>
            <Bell size={16} aria-hidden />
            Reminds you {describeArrival(arrives, viewer)}
          </>
        )}
        {isTooLate &&
          (isRequired
            ? 'That time has passed. Pick a later one.'
            : 'No reminder, because that time has passed.')}
      </p>
    </div>
  );
}

/** "tomorrow at 9:00" */
function describeArrival(at: number, viewer: Viewer): string {
  const day = formatDue({ at, zone: viewer.zone, allDay: true }, viewer);
  return `${inSentence(day)} at ${formatTime(at, viewer)}`;
}

interface RowProps {
  id: string;
  name: string;
  children: ReactNode;
}

function Row({ id, name, children }: RowProps) {
  return (
    <div className={styles.row}>
      <span id={id} className={styles.name}>
        {name}
      </span>
      <div className={styles.options}>{children}</div>
    </div>
  );
}
