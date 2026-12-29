import type { Node } from '@tiptap/pm/model';
import { PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import { TASK_BLOCK, TASK_ID } from '../tasks/task-block';

/** A task that has just got its id. Its other fields still have to be written. */
export interface NewTask {
  id: string;
  /** The task it was pasted from, if it is a copy. */
  copyOf: string | null;
}

interface FoundTask {
  pos: number;
  id: string | null;
}

const newTasksKey = new PluginKey('new-tasks');

/** What `fixTaskIds` made, read from its transaction. */
export function readNewTasks(transaction: Transaction): readonly NewTask[] {
  return (transaction.getMeta(newTasksKey) as readonly NewTask[] | undefined) ?? [];
}

/**
 * Gives new tasks an id and copies an id of their own. Two blocks with one id would share one
 * date. Null if there is nothing to fix.
 */
export function fixTaskIds(
  transactions: readonly Transaction[],
  before: EditorState,
  after: EditorState,
  newId: () => string,
): Transaction | null {
  const tasks = findTasks(after.doc);
  const originals = findOriginals(tasks, transactions, before);
  const fix = after.tr;
  const newTasks: NewTask[] = [];
  for (const { pos, id } of tasks) {
    if (id && originals.get(id) === pos) continue;
    const task = { id: newId(), copyOf: id };
    newTasks.push(task);
    fix.setNodeAttribute(pos, TASK_ID, task.id);
  }
  return newTasks.length > 0 ? fix.setMeta(newTasksKey, newTasks) : null;
}

/** Which block keeps an id: the one that had it before, or the first one if that is gone. */
function findOriginals(
  tasks: readonly FoundTask[],
  transactions: readonly Transaction[],
  before: EditorState,
): Map<string, number> {
  const originals = new Map<string, number>();
  const taken = new Set<string>();
  let hasCopies = false;
  for (const { id, pos } of tasks) {
    if (!id) continue;
    hasCopies ||= taken.has(id);
    taken.add(id);
    if (!originals.has(id)) originals.set(id, pos);
  }
  if (!hasCopies) return originals;

  const mapping = new Mapping(transactions.flatMap(({ mapping: { maps } }) => maps));
  for (const { id, pos } of findTasks(before.doc)) {
    const now = mapping.mapResult(pos);
    const isStillThere = tasks.some((task) => task.id === id && task.pos === now.pos);
    if (id && !now.deletedAfter && isStillThere) originals.set(id, now.pos);
  }
  return originals;
}

function findTasks(doc: Node): FoundTask[] {
  const tasks: FoundTask[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === TASK_BLOCK) {
      tasks.push({ pos, id: node.attrs[TASK_ID] as string | null });
    }
    return !node.isTextblock;
  });
  return tasks;
}
