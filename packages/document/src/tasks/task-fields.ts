import * as Y from 'yjs';
import { z } from 'zod';
import { dueSchema, REMIND_CHOICES, type Due, type Remind } from './due';

const TASKS = 'tasks';

export interface DueEntry {
  id: string;
  value: Due;
  /** The user who set it, as their own app wrote it. Only good enough for a message. */
  by: string;
}

export interface TaskFields {
  done: boolean;
  /** A user id. */
  assignee: string | null;
  remind: Remind;
  /** The date in use. It is the same one on every device. */
  due: DueEntry | null;
  /** Other dates that were set at the same time. Not empty means someone has to choose. */
  otherDues: DueEntry[];
}

const fieldsSchema = z.object({
  done: z.boolean().catch(false),
  assignee: z.string().nullable().catch(null),
  remind: z.enum(REMIND_CHOICES).catch('at-due'),
});
const dueEntrySchema = z.object({ value: dueSchema, by: z.string() });

/**
 * One flat map, with keys such as `<taskId>/done` and `<taskId>/due/<entryId>`. With a map per
 * task, two devices that both create the inner map would lose what one of them wrote.
 */
export function getTasks(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(TASKS);
}

export function createTask(doc: Y.Doc, taskId: string, assignee: string | null): void {
  changeTask(doc, taskId, { assignee });
}

export function changeTask(
  doc: Y.Doc,
  taskId: string,
  change: Partial<Pick<TaskFields, 'done' | 'assignee' | 'remind'>>,
): void {
  doc.transact(() => {
    for (const [field, value] of Object.entries(change)) {
      getTasks(doc).set(`${taskId}/${field}`, value);
    }
  });
}

/**
 * Removes the dates this device can see and adds the new one. A date that someone else sets at
 * the same time stays, so nobody's choice is lost without a word.
 */
export function setDue(
  doc: Y.Doc,
  taskId: string,
  value: Due | null,
  by: string,
  entryId: string,
): void {
  const tasks = getTasks(doc);
  const prefix = duePrefix(taskId);
  doc.transact(() => {
    for (const key of [...tasks.keys()]) if (key.startsWith(prefix)) tasks.delete(key);
    if (value) tasks.set(prefix + entryId, { value, by });
  });
}

/** For a pasted task. The copy changes on its own from then on. */
export function copyTask(doc: Y.Doc, from: string, to: string): void {
  const tasks = getTasks(doc);
  doc.transact(() => {
    for (const [key, value] of [...tasks.entries()]) {
      if (key.startsWith(`${from}/`)) tasks.set(to + key.slice(from.length), value);
    }
  });
}

/** Missing or damaged fields fall back to their defaults. */
export function readTask(doc: Y.Doc, taskId: string): TaskFields {
  const tasks = getTasks(doc);
  const [due = null, ...rest] = readDues(tasks, taskId);
  return {
    ...fieldsSchema.parse({
      done: tasks.get(`${taskId}/done`),
      assignee: tasks.get(`${taskId}/assignee`),
      remind: tasks.get(`${taskId}/remind`),
    }),
    due,
    otherDues: rest.filter(({ value }) => due && !isSameDue(value, due.value)),
  };
}

/** Sorted by id. The ids are random, so the first one is a fair choice that all devices share. */
function readDues(tasks: Y.Map<unknown>, taskId: string): DueEntry[] {
  const prefix = duePrefix(taskId);
  const entries: DueEntry[] = [];
  for (const [key, stored] of tasks.entries()) {
    if (!key.startsWith(prefix)) continue;
    const entry = dueEntrySchema.safeParse(stored);
    if (entry.success) entries.push({ id: key.slice(prefix.length), ...entry.data });
  }
  return entries.sort((a, b) => (a.id < b.id ? -1 : 1));
}

function isSameDue(a: Due, b: Due): boolean {
  return a.at === b.at && a.allDay === b.allDay;
}

function duePrefix(taskId: string): string {
  return `${taskId}/due/`;
}
