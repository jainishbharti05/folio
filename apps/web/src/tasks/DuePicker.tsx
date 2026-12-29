import type { Due, DueEntry, Remind, TaskFields } from '@folio/document';
import { parseDate, parseTime } from '@internationalized/date';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useState } from 'react';
import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DateSegment,
  Heading,
  Label,
  TimeField,
} from 'react-aria-components';
import { formatDue, today, type Viewer } from '../data/task-dates';
import { Button, IconButton } from '../design/Button';
import { readChoice, toStored, wantedRemind, type DueChoice } from './due-choice';
import styles from './DuePicker.module.css';

/** Both change together, because a date in the past also turns the reminder off. */
export interface DueChange {
  due: Due | null;
  remind: Remind;
}

interface DuePickerProps {
  task: TaskFields;
  viewer: Viewer;
  onChange: (change: DueChange) => void;
  onClose: () => void;
}

const REMINDERS: Record<Remind, string> = {
  'at-due': 'At the due time',
  '1h': '1 hour before',
  '1d': '1 day before',
  none: 'None',
};

/** Every choice counts at once, so closing it in any way keeps what was chosen. */
export function DuePicker({ task, viewer, onChange, onClose }: DuePickerProps) {
  const [wanted, setWanted] = useState(() => wantedRemind(task, viewer.now));
  const choice = readChoice(task, viewer.zone);
  const now = parseDate(today(viewer));
  // The month on screen. It follows the buttons, and the arrows can move it away.
  const [shown, setShown] = useState(() => (choice ? parseDate(choice.day) : now));
  const choose = (change: Partial<DueChoice>) => {
    if (change.day) setShown(parseDate(change.day));
    const next = { day: now.toString(), time: null, ...choice, remind: wanted, ...change };
    onChange(toStored(next, viewer));
  };
  const chooseReminder = (remind: Remind) => {
    setWanted(remind);
    choose({ remind });
  };
  const isTooLate = choice?.remind === 'none' && wanted !== 'none';

  return (
    <div className={styles.picker}>
      {task.due && task.otherDues.length > 0 && (
        <Conflict
          entries={[task.due, ...task.otherDues]}
          viewer={viewer}
          onChoose={(due) => onChange({ due, remind: task.remind })}
        />
      )}
      <div className={styles.quick}>
        <Button onPress={() => choose({ day: now.toString() })}>Today</Button>
        <Button onPress={() => choose({ day: now.add({ days: 1 }).toString() })}>Tomorrow</Button>
        <Button onPress={() => choose({ day: nextMonday(now).toString() })}>Next week</Button>
      </div>
      <Calendar
        aria-label="Due date"
        value={choice ? parseDate(choice.day) : null}
        onChange={(day) => choose({ day: day.toString() })}
        focusedValue={shown}
        onFocusChange={setShown}
        firstDayOfWeek="mon"
      >
        <header className={styles.month}>
          <Heading />
          <IconButton slot="previous" label="Previous month">
            <ChevronLeft size={18} aria-hidden />
          </IconButton>
          <IconButton slot="next" label="Next month">
            <ChevronRight size={18} aria-hidden />
          </IconButton>
        </header>
        <CalendarGrid className={styles.grid ?? ''}>
          <CalendarGridHeader>
            {(day) => <CalendarHeaderCell>{day}</CalendarHeaderCell>}
          </CalendarGridHeader>
          <CalendarGridBody>
            {(date) => (
              <CalendarCell
                date={date}
                className={styles.day ?? ''}
                data-is-today={date.compare(now) === 0 || undefined}
              />
            )}
          </CalendarGridBody>
        </CalendarGrid>
      </Calendar>
      {choice && (
        <>
          <div className={styles.row}>
            <TimeField
              className={styles.time ?? ''}
              value={choice.time ? parseTime(choice.time) : null}
              onChange={(time) => time && choose({ time: time.toString().slice(0, 5) })}
            >
              <Label>Time</Label>
              <DateInput className={styles.timeInput ?? ''}>
                {(segment) => <DateSegment segment={segment} className={styles.segment ?? ''} />}
              </DateInput>
            </TimeField>
            {choice.time && (
              <IconButton label="Remove the time" onPress={() => choose({ time: null })}>
                <X size={16} aria-hidden />
              </IconButton>
            )}
          </div>
          <label className={styles.row}>
            <span>Reminder</span>
            <select
              value={choice.remind}
              onChange={(event) => chooseReminder(event.target.value as Remind)}
            >
              {Object.entries(REMINDERS).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <p className={styles.hint} role="status">
            {isTooLate && 'No reminder, because that time has passed.'}
            {!isTooLate && !choice.time && choice.remind !== 'none' && 'Counts as due at 09:00.'}
          </p>
          <footer className={styles.footer}>
            <AriaButton
              className={styles.remove ?? ''}
              onPress={() => {
                onChange({ due: null, remind: wanted });
                onClose();
              }}
            >
              Remove date
            </AriaButton>
            <Button look="main" onPress={onClose}>
              Done
            </Button>
          </footer>
        </>
      )}
    </div>
  );
}

interface ConflictProps {
  /** The date in use comes first. */
  entries: readonly DueEntry[];
  viewer: Viewer;
  onChoose: (due: Due) => void;
}

function Conflict({ entries, viewer, onChoose }: ConflictProps) {
  return (
    <section className={styles.conflict} aria-label="Two dates">
      <p>
        {entries.length === 2 ? 'Two' : entries.length} dates were set while offline. The first one
        is in use now.
      </p>
      <div className={styles.choices}>
        {entries.map(({ id, value }, index) => (
          <Button key={id} onPress={() => onChoose(value)}>
            {index === 0 ? 'Keep' : 'Use'} {formatDue(value, viewer)}
          </Button>
        ))}
      </div>
    </section>
  );
}

function nextMonday(day: ReturnType<typeof parseDate>) {
  const weekday = (day.toDate('UTC').getUTCDay() + 6) % 7;
  return day.add({ days: 7 - weekday });
}
