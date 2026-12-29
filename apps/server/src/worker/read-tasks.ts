import type { ReadTasks, TaskDue, TaskRow } from '@folio/db';
import { dueDay, listTasks, remindAt, type Due } from '@folio/document';
import { z } from 'zod';
import { loadUpdates } from './load-updates';

const MAX_BODY = 500;
const uuid = z.guid();

/**
 * The tasks of a page as rows. The content comes from people's devices, so anything the
 * database would refuse is left out here instead of stopping the whole page.
 */
export const readTasks: ReadTasks = (updates) => {
  const doc = loadUpdates(updates);
  const rows = new Map<string, TaskRow>();
  for (const { id, text, done, assignee, due, remind, otherDues } of listTasks(doc)) {
    if (!uuid.safeParse(id).success || rows.has(id)) continue;
    const at = due && remindAt(due.value, remind);
    rows.set(id, {
      id,
      body: storableText(text),
      done,
      assigneeId: assignee === null ? null : storableText(assignee),
      due: due && toTaskDue(due.value),
      hasDueConflict: otherDues.length > 0,
      remindAt: at === null ? null : new Date(at),
    });
  }
  doc.destroy();
  return [...rows.values()];
};

function toTaskDue(due: Due): TaskDue {
  return due.allDay
    ? { at: null, onDay: dueDay(due), timeZone: due.zone }
    : { at: new Date(due.at), onDay: null, timeZone: due.zone };
}

/** Postgres stores neither zero bytes nor half of a surrogate pair. */
function storableText(text: string): string {
  return text.replaceAll('\0', '').slice(0, MAX_BODY).toWellFormed();
}
