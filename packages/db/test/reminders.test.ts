import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import {
  appendUpdates,
  applyPageCommand,
  claimDeliveries,
  dispatchDueReminders,
  findNextReminderTime,
  finishDelivery,
  listChangedPages,
  projectPage,
  type TaskRow,
} from '../src/index';
import {
  createTestDatabase,
  insertTestSubscription,
  insertTestTeam,
  insertTestUser,
  setTestRole,
  type TestDatabase,
} from '../src/testing';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

let database: TestDatabase;
let userId: string;
let teamId: string;
let pageId: string;
const taskId = randomUUID();

beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.drop());
beforeEach(async () => {
  await sql`TRUNCATE "user" CASCADE`.execute(database.db);
  userId = await insertTestUser(database.db, 'Asha');
  teamId = await insertTestTeam(database.db, userId);
  pageId = await createPage();
});

async function createPage(): Promise<string> {
  const id = randomUUID();
  await applyPageCommand(database.db, userId, {
    id: randomUUID(),
    change: {
      type: 'create',
      pageId: id,
      workspaceId: teamId,
      parentId: null,
      sortKey: 'a0',
      kind: 'text',
      schemaVersion: 1,
    },
  });
  return id;
}

/** A task that is due, and reminded, this long from now. */
function task(inMs: number, change: Partial<TaskRow> = {}): TaskRow {
  const at = new Date(Date.now() + inMs);
  return {
    id: taskId,
    body: 'Call the printer',
    done: false,
    assigneeId: userId,
    due: { at, onDay: null, timeZone: 'Asia/Kolkata' },
    hasDueConflict: false,
    remindAt: at,
    ...change,
  };
}

async function project(...tasks: TaskRow[]): Promise<void> {
  await appendUpdates(database.db, pageId, [{ authorId: userId, update: Uint8Array.of(1) }], 1);
  await projectPage(database.db, pageId, () => ({ tasks, imageIds: [] }));
}

async function reminder() {
  return database.db
    .selectFrom('reminders')
    .select(['status', 'generation', 'user_id', 'fire_at'])
    .where('page_id', '=', pageId)
    .executeTakeFirst();
}

async function deliveryStatuses(): Promise<string[]> {
  const rows = await database.db.selectFrom('notification_deliveries').select('status').execute();
  return rows.map((row) => row.status).sort();
}

test('a stored edit puts its page in the queue, and projecting it empties the queue', async () => {
  await appendUpdates(database.db, pageId, [{ authorId: userId, update: Uint8Array.of(7) }], 1);
  expect(await listChangedPages(database.db, 10)).toEqual([pageId]);
  let read: number[][] = [];
  await projectPage(database.db, pageId, (updates) => {
    read = updates.map((update) => [...update]);
    return { tasks: [task(HOUR)], imageIds: [] };
  });
  expect(read).toEqual([[7]]);
  expect(await listChangedPages(database.db, 10)).toEqual([]);
  expect(await reminder()).toMatchObject({ status: 'scheduled', generation: 1 });
});

test('an edit that arrives while its page is read stays in the queue', async () => {
  await appendUpdates(database.db, pageId, [{ authorId: userId, update: Uint8Array.of(1) }], 1);
  let late: Promise<unknown> | undefined;
  await projectPage(database.db, pageId, () => {
    late = appendUpdates(database.db, pageId, [{ authorId: userId, update: Uint8Array.of(2) }], 1);
    return { tasks: [], imageIds: [] };
  });
  await late;
  expect(await listChangedPages(database.db, 10)).toEqual([pageId]);
});

test('a page that cannot be read keeps its place in the queue', async () => {
  await project(task(HOUR));
  await appendUpdates(database.db, pageId, [{ authorId: userId, update: Uint8Array.of(1) }], 1);
  const broken = projectPage(database.db, pageId, () => {
    throw new Error('unreadable');
  });
  await expect(broken).rejects.toThrow('unreadable');
  expect(await listChangedPages(database.db, 10)).toEqual([pageId]);
  expect(await reminder()).toMatchObject({ status: 'scheduled' });
});

test('new text leaves the reminder alone, a new time or person starts a new one', async () => {
  const first = task(HOUR);
  await project(first);
  await project({ ...first, body: 'Call the other printer' });
  expect(await reminder()).toMatchObject({ generation: 1 });
  await project(task(2 * HOUR));
  expect(await reminder()).toMatchObject({ generation: 2, status: 'scheduled' });

  const benId = await insertTestUser(database.db, 'Ben');
  await setTestRole(database.db, teamId, benId, 'editor');
  await project(task(2 * HOUR, { assigneeId: benId }));
  expect(await reminder()).toMatchObject({ generation: 3, user_id: benId });
});

test.each<[string, Partial<TaskRow>[]]>([
  ['done', [{ done: true }]],
  ['deleted', []],
  ['unassigned', [{ assigneeId: null }]],
  ['given to someone without access', [{ assigneeId: 'nobody' }]],
  ['not to be reminded of', [{ remindAt: null }]],
])('a task that is %s cancels its reminder', async (_case, changes) => {
  await project(task(HOUR));
  await project(...changes.map((change) => task(HOUR, change)));
  expect(await reminder()).toMatchObject({ status: 'cancelled' });
});

test('unticking a task brings the reminder back if its time is still to come', async () => {
  const soon = task(HOUR);
  await project(soon);
  await project({ ...soon, done: true });
  await project(soon);
  expect(await reminder()).toMatchObject({ status: 'scheduled', generation: 2 });
});

test('unticking a task after its time does not send an old reminder', async () => {
  const over = task(-HOUR);
  await project(over);
  await project({ ...over, done: true });
  await project(over);
  expect(await reminder()).toMatchObject({ status: 'missed' });
});

test.each([
  ['a few seconds', 5_000, 'scheduled'],
  ['an hour', HOUR, 'scheduled'],
  ['two days', 48 * HOUR, 'missed'],
])('a reminder that reaches the server %s after its time', async (_case, ago, status) => {
  await project(task(-ago));
  expect(await reminder()).toMatchObject({ status });
});

test('nothing is sent before its time', async () => {
  await insertTestSubscription(database.db, userId);
  await project(task(MINUTE));
  expect(await dispatchDueReminders(database.db)).toBe(0);
  expect(await deliveryStatuses()).toEqual([]);
});

test('two workers create one delivery per reminder and device', async () => {
  await insertTestSubscription(database.db, userId);
  await insertTestSubscription(database.db, userId);
  await project(...Array.from({ length: 1000 }, () => task(-1000, { id: randomUUID() })));

  const work = async () => {
    const claimed: string[] = [];
    while ((await dispatchDueReminders(database.db)) > 0);
    for (;;) {
      const batch = await claimDeliveries(database.db, 50);
      if (batch.length === 0) return claimed;
      claimed.push(...batch.map(({ id }) => id));
      for (const delivery of batch) await finishDelivery(database.db, delivery, { type: 'sent' });
    }
  };
  // Each looks for due reminders to the end first, so some deliveries exist when either claims.
  const claimed = (await Promise.all([work(), work()])).flat();
  claimed.push(...(await work()));
  expect(claimed).toHaveLength(2000);
  expect(new Set(claimed).size).toBe(2000);
  const { rows } = await sql<{ status: string; attempts: number; count: string }>`
    SELECT status, attempts, count(*) FROM notification_deliveries GROUP BY 1, 2
  `.execute(database.db);
  expect(rows).toEqual([{ status: 'sent', attempts: 1, count: '2000' }]);
});

/** One due reminder on one device, claimed by a worker. */
async function claimOne() {
  const subscriptionId = await insertTestSubscription(database.db, userId);
  const due = task(-1000);
  await project(due);
  await dispatchDueReminders(database.db);
  const [delivery] = await claimDeliveries(database.db, 50);
  if (!delivery) throw new Error('There was nothing to claim.');
  return { delivery, subscriptionId, due };
}

async function endLease(): Promise<void> {
  await sql`UPDATE notification_deliveries SET next_attempt_at = now()`.execute(database.db);
}

test('a claimed delivery carries what the message needs', async () => {
  const { delivery, due } = await claimOne();
  expect(delivery).toMatchObject({
    attempts: 1,
    generation: 1,
    message: {
      body: 'Call the printer',
      pageId,
      taskId,
      isInNote: true,
      dueAt: due.due?.at,
      isOverdue: false,
    },
  });
  expect(await claimDeliveries(database.db, 50)).toEqual([]);
});

test('a worker that died while sending is followed by another one', async () => {
  const { delivery: first } = await claimOne();
  await endLease();
  const [second] = await claimDeliveries(database.db, 50);
  expect(second).toMatchObject({ id: first.id, attempts: 2 });
  if (!second) return;

  // The first one was only slow. Its answer must not overwrite what the second one is doing.
  await finishDelivery(database.db, first, { type: 'failed', error: 'too late' });
  expect(await deliveryStatuses()).toEqual(['sending']);
  await finishDelivery(database.db, second, { type: 'sent' });
  expect(await deliveryStatuses()).toEqual(['sent']);
});

test('a retry waits, and a device that is gone is forgotten', async () => {
  const { delivery } = await claimOne();
  await finishDelivery(database.db, delivery, { type: 'retry', afterMs: 30_000, error: '503' });
  expect(await claimDeliveries(database.db, 50)).toEqual([]);
  await endLease();
  const [again] = await claimDeliveries(database.db, 50);
  if (!again) throw new Error('The retry was not claimed.');
  await finishDelivery(database.db, again, { type: 'gone' });
  expect(await database.db.selectFrom('push_subscriptions').selectAll().execute()).toEqual([]);
});

test.each<[string, (due: TaskRow) => Promise<void>]>([
  ['the task was done', (due) => project({ ...due, done: true })],
  ['the reminder was turned off', (due) => project({ ...due, remindAt: null })],
  ['the time was moved', () => project(task(HOUR))],
  ['the person lost access', () => setTestRole(database.db, teamId, userId, null)],
])('a delivery that waits for a retry is dropped when %s', async (_case, change) => {
  const { delivery, due } = await claimOne();
  await finishDelivery(database.db, delivery, { type: 'retry', afterMs: 0, error: '503' });
  await change(due);
  expect(await claimDeliveries(database.db, 50)).toEqual([]);
  expect(await deliveryStatuses()).toEqual(['skipped']);
});

test('a task that did not change is not written again', async () => {
  const same = task(HOUR);
  const version = () => sql`SELECT xmin::text FROM tasks`.execute(database.db);
  await project(same);
  const { rows: before } = await version();
  await project(same);
  expect((await version()).rows).toEqual(before);
});

test('the next time to send is that of a reminder or of another attempt', async () => {
  expect(await findNextReminderTime(database.db)).toBeNull();
  await insertTestSubscription(database.db, userId);
  await project(task(HOUR));
  expect(await findNextReminderTime(database.db)).toEqual((await reminder())?.fire_at);

  await project(task(-MINUTE));
  await dispatchDueReminders(database.db);
  const [delivery] = await claimDeliveries(database.db, 10);
  if (!delivery) throw new Error('Nothing to deliver');
  await finishDelivery(database.db, delivery, { type: 'retry', afterMs: 2 * MINUTE, error: '503' });
  const next = await findNextReminderTime(database.db);
  expect(next?.getTime()).toBeGreaterThan(Date.now() + MINUTE);

  await project(task(HOUR, { done: true }));
  await database.db.deleteFrom('notification_deliveries').execute();
  expect(await findNextReminderTime(database.db)).toBeNull();
});
