import * as Y from 'yjs';
import { getBody } from '../page-document';
import { updateText } from '../text-diff';
import { TASK_BLOCK, TASK_ID } from './task-block';
import { createTask } from './task-fields';

/**
 * Tasks without a note are blocks in a page of their own that no editor opens. These functions
 * do what the editor does for tasks in notes.
 */

export interface NewLooseTask {
  id: string;
  text: string;
  /** A user id. */
  assignee: string | null;
}

/** Adding a removed task again, with its old id, brings its date and reminder back. */
export function addTask(doc: Y.Doc, { id, text, assignee }: NewLooseTask): void {
  const line = new Y.XmlElement('paragraph');
  line.insert(0, [new Y.XmlText(text)]);
  const task = new Y.XmlElement(TASK_BLOCK);
  task.setAttribute(TASK_ID, id);
  task.insert(0, [line]);
  const list = new Y.XmlElement('taskList');
  list.insert(0, [task]);
  doc.transact(() => {
    getBody(doc).push([list]);
    createTask(doc, id, assignee);
  });
}

export function renameTask(doc: Y.Doc, taskId: string, text: string): void {
  const line = findTask(doc, taskId)?.get(0);
  const words = line instanceof Y.XmlElement ? line.get(0) : null;
  if (words instanceof Y.XmlText) updateText(words, text);
}

/** Its date and reminder stay behind, as they do when a task is deleted in a note. */
export function removeTask(doc: Y.Doc, taskId: string): void {
  const list = findTask(doc, taskId)?.parent;
  const body = getBody(doc);
  const index = body.toArray().findIndex((block) => block === list);
  if (index >= 0) body.delete(index);
}

function findTask(doc: Y.Doc, taskId: string): Y.XmlElement | null {
  for (const node of getBody(doc).createTreeWalker(() => true)) {
    if (node instanceof Y.XmlElement && node.nodeName === TASK_BLOCK) {
      if (node.getAttribute(TASK_ID) === taskId) return node;
    }
  }
  return null;
}
