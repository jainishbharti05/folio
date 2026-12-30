import { changeTask, setDue } from '@folio/document';
import { editPage, type ListedTask } from '@folio/sync-client';
import { useCallback, useState, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';
import { useNotes } from '../data/NotesProvider';
import { useNotice } from '../design/Notice';
import type { DueChange } from './useDueChoice';

/** Every task that is assigned to this person, from all notes that they can edit. */
export function useMyTasks(): readonly ListedTask[] {
  const { account, tasks } = useNotes();
  const all = useSyncExternalStore(tasks.subscribe, tasks.getTasks);
  return all.filter((task) => task.canEdit && task.assignee === account.user.id);
}

/** Notes that the server lists but this device doesn't have yet. */
export function useMissingPages(): number {
  const { tasks } = useNotes();
  return useSyncExternalStore(tasks.subscribe, tasks.getMissingPages);
}

export interface TaskActions {
  setDone: (task: ListedTask, done: boolean) => void;
  setDue: (task: ListedTask, change: DueChange) => void;
}

/** Changes tasks without opening their note on the screen. It works offline like any edit. */
export function useTaskActions(): TaskActions {
  const { account, store } = useNotes();
  const showNotice = useNotice();
  const userId = account.user.id;

  const edit = useCallback(
    ({ pageId }: ListedTask, change: (doc: Y.Doc) => void) => {
      editPage(store, pageId, Date.now, change).catch(() =>
        showNotice({ text: "Couldn't change the task. Nothing was saved." }),
      );
    },
    [store, showNotice],
  );
  return {
    setDone: (task, done) => edit(task, (doc) => changeTask(doc, task.id, { done })),
    setDue: (task, { due, remind }) =>
      edit(task, (doc) => {
        setDue(doc, task.id, due, userId, crypto.randomUUID());
        changeTask(doc, task.id, { remind });
      }),
  };
}

/**
 * Open tasks, for a list where they can be ticked. One that is ticked there stays until you
 * leave, so the list doesn't jump and a slip is easy to fix.
 */
export function useOpenTasks(): { tasks: ListedTask[]; actions: TaskActions } {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const actions = useTaskActions();
  const tasks = useMyTasks().filter(({ id, done }) => !done || ticked.has(id));
  return {
    tasks,
    actions: {
      ...actions,
      setDone: (task, done) => {
        setTicked(new Set([...ticked, task.id]));
        actions.setDone(task, done);
      },
    },
  };
}
