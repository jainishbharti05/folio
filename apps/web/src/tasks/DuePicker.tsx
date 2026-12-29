import type { Remind, TaskFields } from '@folio/document';
import { Button as AriaButton } from 'react-aria-components';
import { today, type Viewer } from '../data/task-dates';
import { Button } from '../design/Button';
import { quickDays, REMINDER_NAMES } from './due-choice';
import { DueConflict } from './DueConflict';
import styles from './DuePicker.module.css';
import { DueTimeField } from './DueTimeField';
import { MonthCalendar } from './MonthCalendar';
import { useDueChoice, type DueChange } from './useDueChoice';

interface DuePickerProps {
  task: TaskFields;
  viewer: Viewer;
  onChange: (change: DueChange) => void;
  onClose: () => void;
}

/** Every choice counts at once, so closing it in any way keeps what was chosen. */
export function DuePicker({ task, viewer, onChange, onClose }: DuePickerProps) {
  const { choice, isTooLate, choose, removeDate } = useDueChoice(task, viewer, onChange);
  return (
    <div className={styles.picker}>
      {task.due && task.otherDues.length > 0 && (
        <DueConflict
          entries={[task.due, ...task.otherDues]}
          viewer={viewer}
          onChoose={(due) => onChange({ due, remind: task.remind })}
        />
      )}
      <div className={styles.quick}>
        {quickDays(viewer).map(({ name, day }) => (
          <Button key={name} onPress={() => choose({ day })}>
            {name}
          </Button>
        ))}
      </div>
      <MonthCalendar
        day={choice?.day ?? null}
        today={today(viewer)}
        onChange={(day) => choose({ day })}
      />
      {choice && (
        <>
          <DueTimeField time={choice.time} onChange={(time) => choose({ time })} />
          <label className={styles.row}>
            <span>Reminder</span>
            <select
              value={choice.remind}
              onChange={(event) => choose({ remind: event.target.value as Remind })}
            >
              {Object.entries(REMINDER_NAMES).map(([value, name]) => (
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
                removeDate();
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
