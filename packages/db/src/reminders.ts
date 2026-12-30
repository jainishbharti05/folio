import { sql } from 'kysely';
import type { Database } from './database';

const REMINDERS_PER_RUN = 100;
/** Longer than any attempt can take. After it, another worker may try the delivery again. */
const LEASE = sql`interval '60 seconds'`;

/** Creates one delivery per device for reminders whose time has come. Returns how many it took. */
export async function dispatchDueReminders(db: Database): Promise<number> {
  const result = await sql`
    WITH due AS (
      SELECT id, user_id, generation FROM reminders
      WHERE status = 'scheduled' AND fire_at <= now()
      ORDER BY fire_at
      FOR UPDATE SKIP LOCKED
      LIMIT ${REMINDERS_PER_RUN}
    ), fan_out AS (
      INSERT INTO notification_deliveries (reminder_id, generation, subscription_id)
      SELECT due.id, due.generation, s.id
      FROM due JOIN push_subscriptions s ON s.user_id = due.user_id
      ON CONFLICT DO NOTHING
    )
    UPDATE reminders SET status = 'dispatched' FROM due WHERE reminders.id = due.id
  `.execute(db);
  return Number(result.numAffectedRows ?? 0);
}

export interface ReminderMessage {
  body: string;
  pageId: string;
  taskId: string;
  /** Otherwise it is in the list of tasks without a note. */
  isInNote: boolean;
  /** One of the two: a time, or a day such as 2027-01-08. */
  dueAt: Date | null;
  dueOn: string | null;
  isOverdue: boolean;
}

export interface ClaimedDelivery {
  id: string;
  attempts: number;
  reminderId: string;
  generation: number;
  subscription: { id: string; endpoint: string; p256dh: string; auth: string };
  message: ReminderMessage;
}

/**
 * Takes deliveries that are ready and gives them a lease. Those that no longer make sense, for
 * example because the task was done in the meantime, are skipped and not returned.
 */
export async function claimDeliveries(db: Database, limit: number): Promise<ClaimedDelivery[]> {
  const { rows } = await sql<ClaimedDelivery & { isWanted: boolean }>`
    WITH ready AS (
      SELECT id FROM notification_deliveries
      WHERE status IN ('pending', 'sending') AND next_attempt_at <= now()
      ORDER BY next_attempt_at
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    ), checked AS (
      SELECT ready.id, r.id AS reminder_id, r.page_id, t.task_id, t.body, t.due_at, t.due_on,
        p.kind <> 'tasks' AS is_in_note,
        t.task_id IS NOT NULL AND NOT t.done AND r.generation = d.generation
          AND effective_role(r.page_id, r.user_id) IS NOT NULL AS is_wanted
      FROM ready
      JOIN notification_deliveries d ON d.id = ready.id
      JOIN reminders r ON r.id = d.reminder_id
      JOIN pages p ON p.id = r.page_id
      LEFT JOIN tasks t ON t.page_id = r.page_id AND t.task_id = r.task_id
    )
    UPDATE notification_deliveries d SET
      status = CASE WHEN is_wanted THEN 'sending' ELSE 'skipped' END,
      attempts = d.attempts + is_wanted::int,
      next_attempt_at = now() + ${LEASE}
    FROM checked c, push_subscriptions s
    WHERE d.id = c.id AND s.id = d.subscription_id
    RETURNING d.id, d.attempts, d.generation, c.reminder_id AS "reminderId",
      c.is_wanted AS "isWanted",
      jsonb_build_object(
        'id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth
      ) AS subscription,
      jsonb_build_object(
        'body', c.body, 'pageId', c.page_id, 'taskId', c.task_id, 'isInNote', c.is_in_note,
        'dueAt', c.due_at,
        'dueOn', c.due_on, 'isOverdue', coalesce(c.due_at < now() - interval '1 minute', false)
      ) AS message
  `.execute(db);
  return rows
    .filter((row) => row.isWanted)
    .map(({ id, attempts, reminderId, generation, subscription, message }) => {
      const dueAt = message.dueAt && new Date(message.dueAt);
      return {
        id,
        attempts,
        reminderId,
        generation,
        subscription,
        message: { ...message, dueAt },
      };
    });
}

export type DeliveryOutcome =
  | { type: 'sent' }
  /** The browser unsubscribed, so its subscription goes too. */
  | { type: 'gone' }
  | { type: 'retry'; afterMs: number; error: string }
  | { type: 'failed'; error: string };

/**
 * Stores what became of an attempt. An answer that comes after the lease ended is ignored if
 * another worker has started an attempt of its own.
 */
export async function finishDelivery(
  db: Database,
  { id, attempts, subscription }: ClaimedDelivery,
  outcome: DeliveryOutcome,
): Promise<void> {
  if (outcome.type === 'gone') {
    await db.deleteFrom('push_subscriptions').where('id', '=', subscription.id).execute();
    return;
  }
  const attempt = db
    .updateTable('notification_deliveries')
    .where('id', '=', id)
    .where('attempts', '=', attempts)
    .where('status', '=', 'sending');
  if (outcome.type === 'sent') {
    await attempt.set({ status: 'sent', sent_at: sql<Date>`now()`, last_error: null }).execute();
    await db
      .updateTable('push_subscriptions')
      .set({ last_success_at: sql<Date>`now()` })
      .where('id', '=', subscription.id)
      .execute();
  } else if (outcome.type === 'retry') {
    const nextAttempt = sql<Date>`now() + ${outcome.afterMs} * interval '1 millisecond'`;
    await attempt
      .set({ status: 'pending', next_attempt_at: nextAttempt, last_error: outcome.error })
      .execute();
  } else {
    await attempt.set({ status: 'failed', last_error: outcome.error }).execute();
  }
}

/** When there is next something to send. Null if nothing waits. */
export async function findNextReminderTime(db: Database): Promise<Date | null> {
  const { rows } = await sql<{ next: Date | null }>`
    SELECT least(
      (SELECT min(fire_at) FROM reminders WHERE status = 'scheduled'),
      (SELECT min(next_attempt_at) FROM notification_deliveries
        WHERE status IN ('pending', 'sending'))
    ) AS next
  `.execute(db);
  return rows[0]?.next ?? null;
}
