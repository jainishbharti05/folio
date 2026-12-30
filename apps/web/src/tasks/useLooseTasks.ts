import {
  addTask,
  changeTask,
  removeTask,
  renameTask,
  setDue,
  type NewLooseTask,
} from '@folio/document';
import { editPage, editTaskList, type ListedTask } from '@folio/sync-client';
import { useCallback } from 'react';
import type * as Y from 'yjs';
import { askToKeepStorage } from '../data/keep-storage';
import { useNotes } from '../data/NotesProvider';
import { useNotice } from '../design/Notice';
import type { TaskPlaceChoice } from './TaskPlace';
import type { DueChange } from './useDueChoice';

const TOOLS = { now: () => Date.now(), newId: () => crypto.randomUUID() };

/** What the person filled in. `due` is null if the date stays as it is. */
export interface TaskEntry {
  text: string;
  due: DueChange | null;
  place: TaskPlaceChoice;
}

export interface LooseTaskActions {
  add: (entry: TaskEntry) => void;
  save: (task: ListedTask, entry: TaskEntry) => void;
  remove: (task: ListedTask) => void;
}

/** Makes and changes tasks that are not in a note. It works offline like any edit. */
export function useLooseTasks(): LooseTaskActions {
  const { account, store } = useNotes();
  const showNotice = useNotice();
  const userId = account.user.id;

  const orSaySo = useCallback(
    (change: Promise<void>) => {
      change.catch(() => showNotice({ text: "Couldn't save the task. Nothing was changed." }));
    },
    [showNotice],
  );
  const applyDue = (doc: Y.Doc, taskId: string, { due }: TaskEntry) => {
    if (!due) return;
    setDue(doc, taskId, due.due, userId, TOOLS.newId());
    changeTask(doc, taskId, { remind: due.remind });
  };
  const put = (workspaceId: string, task: NewLooseTask, entry?: TaskEntry) =>
    orSaySo(
      editTaskList(store, workspaceId, TOOLS, (doc) => {
        addTask(doc, task);
        if (entry) applyDue(doc, task.id, entry);
      }),
    );

  return {
    add: (entry) => {
      const { workspaceId, assignee } = entry.place;
      put(workspaceId, { id: TOOLS.newId(), text: entry.text, assignee }, entry);
      askToKeepStorage();
    },
    save: (task, entry) =>
      orSaySo(
        editPage(store, task.pageId, TOOLS.now, (doc) => {
          const { assignee } = entry.place;
          renameTask(doc, task.id, entry.text);
          if (assignee !== task.assignee) changeTask(doc, task.id, { assignee });
          applyDue(doc, task.id, entry);
        }),
      ),
    remove: (task) => {
      const { pageId, id, text, assignee } = task;
      orSaySo(editPage(store, pageId, TOOLS.now, (doc) => removeTask(doc, id)));
      showNotice({
        text: `Deleted "${text}".`,
        action: {
          label: 'Undo',
          run: () => put(pageId, { id, text, assignee }),
        },
      });
    },
  };
}
