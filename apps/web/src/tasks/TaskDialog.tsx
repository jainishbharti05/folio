import type { TaskFields } from '@folio/document';
import type { ListedTask } from '@folio/sync-client';
import { useId, useState, type SubmitEvent } from 'react';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { useOfferReach } from '../push/useOfferReach';
import { suggestReminder } from './due-choice';
import { DueField } from './DueField';
import type { DueChange } from './DuePicker';
import styles from './TaskDialog.module.css';
import { useLooseTasks } from './useLooseTasks';
import { useViewer } from './useViewer';

/** A reminder is a task with a date that also notifies. Only how the form starts differs. */
export type TaskForm = { type: 'task' } | { type: 'reminder' } | { type: 'edit'; task: ListedTask };

const WORDS = {
  task: { title: 'New task', field: 'What needs doing?', submit: 'Add task' },
  reminder: { title: 'New reminder', field: 'Remind me to', submit: 'Add reminder' },
  edit: { title: 'Edit task', field: 'Task', submit: 'Save' },
};
const NO_DATE: TaskFields = {
  done: false,
  assignee: null,
  remind: 'at-due',
  due: null,
  otherDues: [],
};

interface TaskDialogProps {
  form: TaskForm;
  onClose: () => void;
}

export function TaskDialog({ form, onClose }: TaskDialogProps) {
  const viewer = useViewer();
  const { add, save, remove } = useLooseTasks();
  const offerReach = useOfferReach();
  const field = useId();
  const [text, setText] = useState(form.type === 'edit' ? form.task.text : '');
  const [change, setChange] = useState<DueChange | null>(() =>
    form.type === 'reminder' ? { due: suggestReminder(viewer), remind: 'at-due' } : null,
  );

  const stored = form.type === 'edit' ? form.task : NO_DATE;
  const task = change ? withChange(stored, change) : stored;
  const reminds = task.due !== null && task.remind !== 'none';
  const lacksTime = form.type === 'reminder' && !reminds;
  const words = WORDS[form.type];

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const entry = { text: text.trim(), due: change };
    if (!entry.text || lacksTime) return;
    if (form.type === 'edit') save(form.task, entry);
    else add(entry);
    if (change && reminds) offerReach();
    onClose();
  };

  return (
    <Dialog
      title={words.title}
      isOpen
      onClose={onClose}
      actions={
        <>
          {form.type === 'edit' && (
            <Button
              look="danger"
              onPress={() => {
                remove(form.task);
                onClose();
              }}
            >
              Delete
            </Button>
          )}
          <Button onPress={onClose}>Cancel</Button>
          <Button
            look="main"
            type="submit"
            form={`${field}-form`}
            isDisabled={!text.trim() || lacksTime}
          >
            {words.submit}
          </Button>
        </>
      }
    >
      <form id={`${field}-form`} onSubmit={submit} className={styles.form}>
        <label htmlFor={field}>{words.field}</label>
        <input
          id={field}
          autoFocus
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className={styles.due}>
          <DueField task={task} text={text} emptyWords="Add a due date" onChange={setChange} />
          <span className={styles.hint} role="status">
            {lacksTime ? 'Pick a time that is still to come.' : describeReminder(task)}
          </span>
        </div>
      </form>
    </Dialog>
  );
}

function describeReminder({ due, remind }: TaskFields): string {
  if (!due || remind === 'none') return '';
  if (remind === '1h') return 'Reminds you 1 hour before';
  if (remind === '1d') return 'Reminds you 1 day before';
  return due.value.allDay ? 'Reminds you at 09:00' : 'Reminds you at that time';
}

function withChange(task: TaskFields, { due, remind }: DueChange): TaskFields {
  return { ...task, due: due && { id: 'draft', by: '', value: due }, remind, otherDues: [] };
}
