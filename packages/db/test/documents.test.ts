import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  appendUpdates,
  applyPageCommand,
  listPages,
  loadDocument,
  saveSummary,
} from '../src/index';
import {
  createTestDatabase,
  insertTestTeam,
  insertTestUser,
  type TestDatabase,
} from '../src/testing';

let database: TestDatabase;
let userId: string;
const pageId = randomUUID();

beforeAll(async () => {
  database = await createTestDatabase();
  userId = await insertTestUser(database.db, 'Asha');
  const placement = {
    workspaceId: await insertTestTeam(database.db, userId),
    parentId: null,
    sortKey: 'a0',
  };
  await applyPageCommand(database.db, userId, {
    id: randomUUID(),
    change: { type: 'create', pageId, ...placement, kind: 'text', schemaVersion: 1 },
  });
});
afterAll(() => database.drop());

function edit(...bytes: number[]) {
  return { authorId: userId, update: Uint8Array.from(bytes) };
}

async function listed() {
  const [page] = await listPages(database.db, userId);
  if (!page) throw new Error('The page is not in the list.');
  return page;
}

test('edits come back in order, and the page needs the newest version among the authors', async () => {
  const before = await listed();
  await appendUpdates(database.db, pageId, [edit(1), edit(2, 3)], 2);
  await appendUpdates(database.db, pageId, [edit(0)], 1);
  const document = await loadDocument(database.db, pageId);
  expect(document?.schemaVersion).toBe(2);
  expect(document?.updates.map((update) => [...update])).toEqual([[1], [2, 3], [0]]);
  expect((await listed()).headTag).not.toBe(before.headTag);
});

test('the list shows the summary', async () => {
  const cover = { pattern: 'wave', palette: 1, seed: 2 };
  await saveSummary(database.db, pageId, { title: 'Trip', preview: 'Night train', cover });
  expect(await listed()).toMatchObject({ title: 'Trip', preview: 'Night train', cover });
});

test('a page that does not exist has no document', async () => {
  expect(await loadDocument(database.db, randomUUID())).toBeNull();
});
