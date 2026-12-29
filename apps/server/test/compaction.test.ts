import { appendUpdates, applyPageCommand, compactPage, listPages, loadDocument } from '@folio/db';
import {
  createTestDatabase,
  insertTestTeam,
  insertTestUser,
  type TestDatabase,
} from '@folio/db/testing';
import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import * as Y from 'yjs';
import { compactPages } from '../src/worker/compaction-job';
import { mergeDocument } from '../src/worker/merge-document';

const POLICY = { updates: 5, oldAfterMinutes: 10, updatesWhenOld: 2 };
const log = pino({ level: 'silent' });

let database: TestDatabase;
let authorId: string;
let teamId: string;
let pageId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  authorId = await insertTestUser(database.db, 'Asha');
  teamId = await insertTestTeam(database.db, authorId);
});
afterAll(() => database.drop());
beforeEach(async () => {
  pageId = randomUUID();
  await applyPageCommand(database.db, authorId, {
    id: randomUUID(),
    change: {
      type: 'create',
      pageId,
      workspaceId: teamId,
      parentId: null,
      sortKey: 'a0',
      kind: 'text',
      schemaVersion: 1,
    },
  });
});

/** Types words one by one and deletes some, each as an update of its own. */
async function write(doc: Y.Doc, count: number): Promise<void> {
  for (let index = 0; index < count; index += 1) {
    const before = Y.encodeStateVector(doc);
    const text = doc.getText('body');
    text.insert(text.length, `word${index} `);
    if (index % 3 === 2) text.delete(0, 4);
    await store(Y.encodeStateAsUpdate(doc, before));
  }
}

const store = (update: Uint8Array) => appendUpdates(database.db, pageId, [{ authorId, update }], 1);

async function read(): Promise<{ text: string; rows: number }> {
  const stored = await loadDocument(database.db, pageId);
  const doc = new Y.Doc();
  for (const update of stored?.updates ?? []) Y.applyUpdate(doc, update);
  return { text: doc.getText('body').toJSON(), rows: stored?.updates.length ?? 0 };
}

test('the page stays the same and takes less space, also the second time', async () => {
  const doc = new Y.Doc();
  await write(doc, 60);
  const first = await compactPage(database.db, pageId, mergeDocument);
  expect(first?.mergedUpdates).toBe(60);
  expect(first?.bytesAfter).toBeLessThan((first?.bytesBefore ?? 0) / 3);
  expect(await read()).toEqual({ text: doc.getText('body').toJSON(), rows: 1 });

  await write(doc, 3);
  await compactPage(database.db, pageId, mergeDocument);
  expect(await read()).toEqual({ text: doc.getText('body').toJSON(), rows: 1 });
  expect(await compactPage(database.db, pageId, mergeDocument)).toBeNull();
});

test('an edit with a lower id that commits during compaction is kept', async () => {
  const doc = new Y.Doc();
  const late = Y.encodeStateAsUpdate(new Y.Doc());
  const client = await database.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'INSERT INTO page_updates (page_id, author_id, update) VALUES ($1, $2, $3)',
      [pageId, authorId, Buffer.from(late)],
    );
    await write(doc, 4);
    await compactPage(database.db, pageId, mergeDocument);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
  expect((await read()).rows).toBe(2);
});

test('writing, loading and two workers at the same time lose nothing', async () => {
  const doc = new Y.Doc();
  let writing = true;
  const compactInALoop = async () => {
    while (writing) await compactPage(database.db, pageId, mergeDocument);
  };
  const loadInALoop = async () => {
    let longest = 0;
    while (writing) {
      const { text } = await read();
      // A load between snapshot and delete would miss words or fail to apply.
      const words = [...text.matchAll(/word(\d+)/g)].map((match) => Number(match[1]));
      const last = words.at(-1) ?? 0;
      expect(last).toBeGreaterThanOrEqual(longest);
      longest = last;
    }
  };
  const others = [compactInALoop(), compactInALoop(), loadInALoop()];
  await write(doc, 150);
  writing = false;
  await Promise.all(others);
  expect((await read()).text).toBe(doc.getText('body').toJSON());
});

test('if merging goes wrong, nothing is deleted', async () => {
  await write(new Y.Doc(), 5);
  const before = await read();
  const broken = () => {
    throw new Error('Out of memory');
  };
  await expect(compactPage(database.db, pageId, broken)).rejects.toThrow('Out of memory');
  expect(await read()).toEqual(before);
});

test('the job takes busy pages at once, quiet ones later, and skips a broken one', async () => {
  await write(new Y.Doc(), 5);
  const busy = pageId;
  await store(Uint8Array.from([9, 9, 9]));
  await compactPages(database.db, log, POLICY);
  expect((await loadDocument(database.db, busy))?.updates).toHaveLength(6);

  const quiet = randomUUID();
  await applyPageCommand(database.db, authorId, {
    id: randomUUID(),
    change: {
      type: 'create',
      pageId: quiet,
      workspaceId: teamId,
      parentId: null,
      sortKey: 'a1',
      kind: 'text',
      schemaVersion: 1,
    },
  });
  pageId = quiet;
  await write(new Y.Doc(), 3);
  await compactPages(database.db, log, POLICY);
  expect((await read()).rows).toBe(3);
  await database.pool.query(
    "UPDATE page_updates SET created_at = now() - interval '11 minutes' WHERE page_id = $1",
    [quiet],
  );
  const tag = async () =>
    (await listPages(database.db, authorId)).find(({ id }) => id === quiet)?.headTag;
  const before = await tag();
  await compactPages(database.db, log, POLICY);
  expect((await read()).rows).toBe(1);
  expect(await tag()).not.toBe(before);
});
