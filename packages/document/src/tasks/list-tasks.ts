import * as Y from 'yjs';
import { getBody } from '../page-document';
import { plainText } from '../plain-text';
import { TASK_BLOCK, TASK_ID } from './task-block';
import { readTask, type TaskFields } from './task-fields';

export interface PageTask extends TaskFields {
  id: string;
  text: string;
}

/** The tasks of a page from top to bottom. Fields whose block was deleted are left out. */
export function listTasks(doc: Y.Doc): PageTask[] {
  const tasks: PageTask[] = [];
  const isTask = (node: unknown) => node instanceof Y.XmlElement && node.nodeName === TASK_BLOCK;
  for (const block of getBody(doc).createTreeWalker(isTask)) {
    if (!(block instanceof Y.XmlElement)) continue;
    const id = block.getAttribute(TASK_ID);
    if (id) tasks.push({ id, text: ownText(block), ...readTask(doc, id) });
  }
  return tasks;
}

/** The first line. What is nested below it is not part of the task. */
function ownText(block: Y.XmlElement): string {
  const line: unknown = block.get(0);
  if (!(line instanceof Y.XmlElement)) return '';
  const parts = line.toArray().filter((node) => node instanceof Y.XmlText);
  return parts.map(plainText).join('').trim();
}
