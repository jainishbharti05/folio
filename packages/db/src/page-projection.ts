import { sql } from 'kysely';
import type { Database } from './database';
import { readStoredUpdates } from './documents';
import { markUsedImages } from './images';

/** A due date is an instant, or a day without a time. */
export type TaskDue = { timeZone: string } & (
  { at: Date; onDay: null } | { at: null; onDay: string }
);

export interface TaskRow {
  id: string;
  body: string;
  done: boolean;
  /** As the document says. It may name someone who can't change the page, or nobody at all. */
  assigneeId: string | null;
  due: TaskDue | null;
  hasDueConflict: boolean;
  remindAt: Date | null;
}

/** What the database keeps of a page besides its document. */
export interface PageContent {
  /** Each id may come only once. */
  tasks: TaskRow[];
  imageIds: string[];
}

/** Reads it out of the stored updates of a page. */
export type ReadPage = (updates: Uint8Array[]) => PageContent;

/** The pages that were edited since they were last projected, longest wait first. */
export async function listChangedPages(db: Database, limit: number): Promise<string[]> {
  const pages = await db
    .selectFrom('page_changes')
    .select('page_id')
    .groupBy('page_id')
    .orderBy(({ fn }) => fn.min('id'))
    .limit(limit)
    .execute();
  return pages.map((page) => page.page_id);
}

/**
 * Brings the tasks, reminders and used images of a page in line with its document. An edit that commits
 * meanwhile keeps its row in the queue, because only the rows seen first are deleted.
 * If `read` throws, nothing changes.
 */
export async function projectPage(db: Database, pageId: string, read: ReadPage): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`project:${pageId}`}, 0))`.execute(
      trx,
    );
    const changes = await trx
      .selectFrom('page_changes')
      .select('id')
      .where('page_id', '=', pageId)
      .execute();
    if (changes.length === 0) return;

    // Read after the queue, so the document holds at least the edits those rows stand for.
    const { tasks, imageIds } = read(await readStoredUpdates(trx, pageId));
    await saveTasks(trx, pageId, JSON.stringify(tasks));
    await saveReminders(trx, pageId);
    await markUsedImages(trx, pageId, imageIds);
    const ids = changes.map((change) => change.id);
    await sql`DELETE FROM page_changes WHERE id = ANY(${ids}::bigint[])`.execute(trx);
  });
}

/** Rows that stay the same are not written, because this runs about once a second while typing. */
async function saveTasks(trx: Database, pageId: string, tasks: string): Promise<void> {
  await sql`
    DELETE FROM tasks
    WHERE page_id = ${pageId}
      AND task_id NOT IN (SELECT (task->>'id')::uuid FROM jsonb_array_elements(${tasks}::jsonb) task)
  `.execute(trx);
  await sql`
    INSERT INTO tasks (
      page_id, task_id, body, done, assignee_id, due_at, due_on, time_zone, due_conflict, remind_at
    )
    SELECT ${pageId}, id, body, done,
      CASE WHEN effective_role(${pageId}, "assigneeId") >= 'editor' THEN "assigneeId" END,
      (due->>'at')::timestamptz, (due->>'onDay')::date, due->>'timeZone',
      "hasDueConflict", "remindAt"
    FROM jsonb_to_recordset(${tasks}::jsonb) AS task (
      id uuid, body text, done boolean, "assigneeId" text, due jsonb,
      "hasDueConflict" boolean, "remindAt" timestamptz
    )
    ON CONFLICT (page_id, task_id) DO UPDATE SET
      body = excluded.body, done = excluded.done, assignee_id = excluded.assignee_id,
      due_at = excluded.due_at, due_on = excluded.due_on, time_zone = excluded.time_zone,
      due_conflict = excluded.due_conflict, remind_at = excluded.remind_at
    WHERE tasks IS DISTINCT FROM excluded
  `.execute(trx);
}

/**
 * Past reminders are judged by the clock of the database. One that is less than a day over is
 * sent late, because its device was offline. An older one, or one that was called off and came
 * back after its time, is only marked as missed.
 */
async function saveReminders(trx: Database, pageId: string): Promise<void> {
  const wanted = sql`
    SELECT task_id FROM tasks
    WHERE page_id = ${pageId}
      AND NOT done AND assignee_id IS NOT NULL AND remind_at IS NOT NULL
  `;
  await sql`
    UPDATE notification_deliveries d SET status = 'skipped'
    FROM reminders r
    WHERE d.reminder_id = r.id AND d.status = 'pending'
      AND r.page_id = ${pageId} AND r.task_id NOT IN (${wanted})
  `.execute(trx);
  await sql`
    UPDATE reminders SET status = 'cancelled'
    WHERE page_id = ${pageId} AND status = 'scheduled' AND task_id NOT IN (${wanted})
  `.execute(trx);
  await sql`
    INSERT INTO reminders AS r (page_id, task_id, user_id, fire_at, status)
    SELECT page_id, task_id, assignee_id, remind_at,
      CASE WHEN remind_at > now() - interval '24 hours' THEN 'scheduled' ELSE 'missed' END
    FROM tasks
    WHERE page_id = ${pageId} AND task_id IN (${wanted})
    ON CONFLICT (page_id, task_id) DO UPDATE SET
      user_id = excluded.user_id,
      fire_at = excluded.fire_at,
      generation = r.generation + 1,
      status = CASE
        WHEN r.fire_at = excluded.fire_at AND r.user_id = excluded.user_id
          AND excluded.fire_at <= now() THEN 'missed'
        ELSE excluded.status
      END
    WHERE r.status = 'cancelled'
      OR r.fire_at <> excluded.fire_at OR r.user_id <> excluded.user_id
  `.execute(trx);
}
