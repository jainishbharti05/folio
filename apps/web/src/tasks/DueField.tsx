import type { TaskFields } from '@folio/document';
import { CalendarDays, CalendarPlus } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, Dialog, DialogTrigger, Popover } from 'react-aria-components';
import { formatDue, isOverdue } from '../data/task-dates';
import styles from './DueField.module.css';
import { DuePicker, type DueChange } from './DuePicker';
import { useViewer } from './useViewer';

interface DueFieldProps {
  task: TaskFields;
  /** The text of the task, so that a screen reader says which one this is. */
  text: string;
  /** Shown beside the icon while there is no date. */
  emptyWords?: string;
  onChange: (change: DueChange) => void;
}

/**
 * Shows when a task is due and opens the picker. The choices are stored together when it closes.
 * In a list by date, storing each one would move the task away from under the open picker.
 */
export function DueField({ task: stored, text, emptyWords, onChange }: DueFieldProps) {
  const [draft, setDraft] = useState<TaskFields | null>(null);
  const change = useRef<DueChange | null>(null);
  const task = draft ?? stored;
  const choose = (next: DueChange) => {
    change.current = next;
    const due = next.due && { id: 'draft', by: '', value: next.due };
    setDraft({ ...task, due, remind: next.remind, otherDues: [] });
  };
  const store = () => {
    if (change.current) onChange(change.current);
    change.current = null;
    setDraft(null);
  };
  const viewer = useViewer();
  const name = text || 'Untitled task';
  const { due, done, otherDues } = task;
  const words = due && formatDue(due.value, viewer);
  const isConflict = otherDues.length > 0;
  const isLate = due !== null && !done && isOverdue(due.value, viewer);
  const status = [isLate && 'overdue', isConflict && 'two dates were set'].filter(Boolean);
  const label = words
    ? `Due ${words}${status.length > 0 ? ` (${status.join(', ')})` : ''}: ${name}`
    : `Add a due date: ${name}`;
  return (
    <DialogTrigger onOpenChange={(isOpen) => !isOpen && store()}>
      <Button
        className={styles.button ?? ''}
        aria-label={label}
        data-empty={!due || undefined}
        data-late={isLate || undefined}
        data-conflict={isConflict || undefined}
      >
        {due ? <CalendarDays size={14} aria-hidden /> : <CalendarPlus size={16} aria-hidden />}
        {(words ?? emptyWords) && <span>{words ?? emptyWords}</span>}
        {isConflict && <span>+{otherDues.length}</span>}
      </Button>
      <Popover className={styles.popover ?? ''} placement="bottom end">
        <Dialog aria-label={`Due date: ${name}`} className={styles.dialog ?? ''}>
          {({ close }) => (
            <DuePicker task={task} viewer={viewer} onChange={choose} onClose={close} />
          )}
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
