import type { TaskFields } from '@folio/document';
import type { ListedTask } from '@folio/sync-client';
import { useId, useState, type KeyboardEvent, type SubmitEvent } from 'react';
import { canEdit } from '../data/access';
import { useNotes, usePersonalWorkspace } from '../data/NotesProvider';
import { useWorkspaces } from '../data/workspaces';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { TextArea } from '../design/TextArea';
import { useOfferReach } from '../push/useOfferReach';
import { suggestReminder } from './due-choice';
import { DueForm } from './DueForm';
import styles from './TaskDialog.module.css';
import { TaskPlace, type TaskPlaceChoice } from './TaskPlace';
import { useLooseTasks } from './useLooseTasks';
import type { DueChange } from './useDueChoice';
import { useViewer } from './useViewer';

/** A reminder is a task with a date that also notifies. Only how the form starts differs. */
export type TaskForm =
  | { type: 'task'; workspaceId?: string }
  | { type: 'reminder' }
  | { type: 'edit'; task: ListedTask };

const WORDS = {
  task: { title: 'New task', field: 'What needs doing?', submit: 'Add task' },
  reminder: { title: 'New reminder', field: 'Remind me to', submit: 'Add reminder' },
  edit: { title: 'Edit task', field: 'Task', submit: 'Save' },
};
const NO_DATE: TaskFields = {
  done: false,
  assignee: null,
  remind: 'none',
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

  const { workspaces, place, setPlace } = useTaskPlace(form);

  const stored = form.type === 'edit' ? form.task : NO_DATE;
  const task = change ? withChange(stored, change) : stored;
  const reminds = task.due !== null && task.remind !== 'none';
  const lacksTime = form.type === 'reminder' && !reminds;
  const words = WORDS[form.type];

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const entry = { text: text.trim(), due: change, place };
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
      isWide
      onClose={onClose}
      actions={
        <>
          {form.type === 'edit' && (
            <div className={styles.delete}>
              <Button
                look="danger"
                onPress={() => {
                  remove(form.task);
                  onClose();
                }}
              >
                Delete
              </Button>
            </div>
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
        <TextArea
          id={field}
          autoFocus
          rows={2}
          autoComplete="off"
          start={text}
          onChange={(event) => setText(event.target.value.replaceAll(/\n+/g, ' '))}
          onKeyDown={submitOnEnter}
        />
        <DueForm
          task={task}
          viewer={viewer}
          isRequired={form.type === 'reminder'}
          onChange={setChange}
        />
        {form.type !== 'reminder' && (
          <TaskPlace choice={place} workspaces={workspaces} onChange={setPlace} />
        )}
      </form>
    </Dialog>
  );
}

/** A new task can go in any list this person can write in. One that exists stays where it is. */
function useTaskPlace(form: TaskForm) {
  const { account } = useNotes();
  const own = usePersonalWorkspace().id;
  const all = useWorkspaces().filter(canEdit);
  const [place, setPlace] = useState<TaskPlaceChoice>(() =>
    form.type === 'edit'
      ? { workspaceId: form.task.workspaceId, assignee: form.task.assignee }
      : {
          workspaceId: (form.type === 'task' ? form.workspaceId : undefined) ?? own,
          assignee: account.user.id,
        },
  );
  const workspaces =
    form.type === 'edit' ? all.filter(({ id }) => id === form.task.workspaceId) : all;
  return { workspaces, place, setPlace };
}

/** A task is one line, however long. The field is tall so that all of it can be read. */
function submitOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

function withChange(task: TaskFields, { due, remind }: DueChange): TaskFields {
  return { ...task, due: due && { id: 'draft', by: '', value: due }, remind, otherDues: [] };
}
