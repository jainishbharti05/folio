import { changeTask, copyTask, createTask, getTasks, setDue } from '@folio/document';
import { fixTaskIds, readNewTasks } from '@folio/document/content';
import { Extension, type Editor } from '@tiptap/core';
import { Plugin } from '@tiptap/pm/state';
import { isChangeOrigin } from '@tiptap/extension-collaboration';
import { ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';
import type { DueChange } from '../../../tasks/useDueChoice';

/** Changes the fields of tasks in the open note. Undo in the editor takes these back too. */
export class TaskEditor {
  readonly doc: Y.Doc;
  readonly #userId: string;
  readonly #newId: () => string;

  constructor(doc: Y.Doc, userId: string, newId: () => string) {
    this.doc = doc;
    this.#userId = userId;
    this.#newId = newId;
  }

  readonly newId = (): string => this.#newId();

  setDone(editor: Editor, taskId: string, done: boolean): void {
    this.#change(editor, () => changeTask(this.doc, taskId, { done }));
  }

  setDue(editor: Editor, taskId: string, { due, remind }: DueChange): void {
    this.#change(editor, () => {
      setDue(this.doc, taskId, due, this.#userId, this.#newId());
      changeTask(this.doc, taskId, { remind });
    });
  }

  /** Part of the edit that made the task, so one Undo takes back both. */
  add(taskId: string, copyOf: string | null): void {
    this.doc.transact(() => {
      if (copyOf) copyTask(this.doc, copyOf, taskId);
      else createTask(this.doc, taskId, this.#userId);
    }, ySyncPluginKey);
  }

  #change(editor: Editor, change: () => void): void {
    undoManagerOf(editor)?.stopCapturing();
    this.doc.transact(change, ySyncPluginKey);
  }
}

export const Tasks = Extension.create<{ tasks: TaskEditor }>({
  name: 'folioTasks',

  onCreate() {
    undoManagerOf(this.editor)?.addToScope(getTasks(this.options.tasks.doc));
  },

  onTransaction({ appendedTransactions }) {
    for (const { id, copyOf } of appendedTransactions.flatMap(readNewTasks)) {
      this.options.tasks.add(id, copyOf);
    }
  },

  addProseMirrorPlugins() {
    const { newId } = this.options.tasks;
    return [
      new Plugin({
        appendTransaction: (transactions, before, after) => {
          // Other people's tasks get their ids where they are made.
          const isLocal = transactions.some((tr) => tr.docChanged && !isChangeOrigin(tr));
          return isLocal ? fixTaskIds(transactions, before, after, newId) : null;
        },
      }),
    ];
  },
});

/** Puts the cursor at the end of a task's text. Nothing happens if the task is gone. */
export function goToTask(editor: Editor, taskId: string): void {
  editor.state.doc.descendants((node, pos) => {
    if (node.attrs['taskId'] !== taskId || !node.firstChild) return true;
    const end = pos + node.firstChild.nodeSize;
    // After this frame, when the tasks have been drawn and have their height.
    requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      editor.commands.focus(end);
      const task = editor.view.nodeDOM(pos);
      if (task instanceof Element) task.scrollIntoView({ block: 'center' });
    });
    return false;
  });
}

function undoManagerOf({ state }: Editor): Y.UndoManager | undefined {
  const undo = yUndoPluginKey.getState(state) as { undoManager: Y.UndoManager } | undefined;
  return undo?.undoManager;
}
