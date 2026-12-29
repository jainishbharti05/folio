import { createDue, createTask, setDue } from '@folio/document';
import { appendUpdates, applyPageCommand } from '@folio/db';
import {
  createTestDatabase,
  insertTestSubscription,
  insertTestTeam,
  insertTestUser,
  type TestDatabase,
} from '@folio/db/testing';
import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import { afterEach, beforeEach, expect, test } from 'vitest';
import * as Y from 'yjs';
import type { PushResult } from '../src/push/push-sender';
import { createTaskProjection, sendReminders } from '../src/worker/index';

const log = pino({ level: 'silent' });
const MINUTE = 60_000;

let database: TestDatabase;
let userId: string;
let pageId: string;
let sent: { endpoint: string; payload: unknown; topic: string }[];
let results: PushResult[];

const push = {
  send: (device: { endpoint: string }, payload: string, { topic }: { topic: string }) => {
    sent.push({ endpoint: device.endpoint, payload: JSON.parse(payload), topic });
    return Promise.resolve(results.shift() ?? { type: 'sent' as const });
  },
};

beforeEach(async () => {
  sent = [];
  results = [];
  database = await createTestDatabase();
  userId = await insertTestUser(database.db, 'Asha');
  const workspaceId = await insertTestTeam(database.db, userId);
  pageId = randomUUID();
  await applyPageCommand(database.db, userId, {
    id: randomUUID(),
    change: {
      type: 'create',
      pageId,
      workspaceId,
      parentId: null,
      sortKey: 'a0',
      kind: 'text',
      schemaVersion: 1,
    },
  });
});
afterEach(() => database.drop());

/** Stores a page whose only task was due a moment ago. */
async function writeDueTask(): Promise<string> {
  const id = randomUUID();
  const doc = new Y.Doc();
  const block = new Y.XmlElement('taskItem');
  block.setAttribute('taskId', id);
  const line = new Y.XmlElement('paragraph');
  line.insert(0, [new Y.XmlText('Call the printer')]);
  block.insert(0, [line]);
  doc.getXmlFragment('body').push([block]);
  createTask(doc, id, userId);
  const due = { ...createDue({ day: '2027-01-08', zone: 'UTC' }), allDay: false, at: Date.now() };
  setDue(doc, id, due, userId, 'a');
  const update = Y.encodeStateAsUpdate(doc);
  await appendUpdates(database.db, pageId, [{ authorId: userId, update }], 3);
  return id;
}

async function delivery() {
  return database.db
    .selectFrom('notification_deliveries')
    .select(['status', 'attempts', 'last_error', 'next_attempt_at'])
    .executeTakeFirst();
}

test('a date in a note becomes a message on each device', async () => {
  await insertTestSubscription(database.db, userId);
  await insertTestSubscription(database.db, userId);
  const taskId = await writeDueTask();
  await createTaskProjection(database.db, log)();
  await sendReminders(database.db, push, log);
  expect(sent).toHaveLength(2);
  const [reminder] = await database.db.selectFrom('reminders').select('id').execute();
  expect(sent[0]).toMatchObject({
    topic: reminder?.id.replaceAll('-', ''),
    payload: {
      type: 'reminder',
      tag: `reminder-${reminder?.id}-1`,
      body: 'Call the printer',
      pageId,
      taskId,
      isOverdue: false,
    },
  });
  await sendReminders(database.db, push, log);
  expect(sent).toHaveLength(2);
});

test('a busy push service is tried again later and later, then given up', async () => {
  await insertTestSubscription(database.db, userId);
  await writeDueTask();
  await createTaskProjection(database.db, log)();
  const waits: number[] = [];
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    results = [{ type: 'busy', retryAfterMs: 0, error: 'Answered 503' }];
    await sendReminders(database.db, push, log);
    const stored = await delivery();
    waits.push(Math.round(((stored?.next_attempt_at.getTime() ?? 0) - Date.now()) / 1000 / 5) * 5);
    await database.db
      .updateTable('notification_deliveries')
      .set({ next_attempt_at: new Date(0) })
      .execute();
  }
  expect(waits.slice(0, 4)).toEqual([30, 120, 600, 3600]);
  expect(await delivery()).toMatchObject({ status: 'failed', attempts: 5 });
});

test('a longer wait that the service asks for is respected', async () => {
  await insertTestSubscription(database.db, userId);
  await writeDueTask();
  await createTaskProjection(database.db, log)();
  results = [{ type: 'busy', retryAfterMs: 5 * MINUTE, error: 'Answered 429' }];
  await sendReminders(database.db, push, log);
  const wait = ((await delivery())?.next_attempt_at.getTime() ?? 0) - Date.now();
  expect(wait).toBeGreaterThan(4 * MINUTE);
});

test('an unreadable page does not hold up the others, and is left alone for a while', async () => {
  await insertTestSubscription(database.db, userId);
  const broken = pageId;
  const update = Uint8Array.of(255, 255, 255);
  await appendUpdates(database.db, broken, [{ authorId: userId, update }], 3);
  const errors: string[] = [];
  const watched = pino({ level: 'error' }, { write: (line: string) => errors.push(line) });
  const project = createTaskProjection(database.db, watched);
  await project();
  await project();
  expect(errors).toHaveLength(1);
});
