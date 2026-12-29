import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { applyPageCommand, listPages, type CommandResult } from '../src/index';
import type { PageChange } from '../src/page-commands';
import {
  createTestDatabase,
  insertTestTeam,
  insertTestUser,
  setTestRole,
  type TestDatabase,
} from '../src/testing';

let database: TestDatabase;
let userId: string;
let workspaceId: string;

beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.drop());
beforeEach(async () => {
  userId = await insertTestUser(database.db, 'Asha');
  workspaceId = await insertTestTeam(database.db, userId);
});

function run(change: PageChange, by = userId, id: string = randomUUID()): Promise<CommandResult> {
  return applyPageCommand(database.db, by, { id, change });
}

async function create(parentId: string | null = null): Promise<string> {
  const pageId = randomUUID();
  await run(creation(pageId, parentId));
  return pageId;
}

function creation(pageId: string, parentId: string | null = null): PageChange {
  const placement = { workspaceId, parentId, sortKey: 'a0' };
  return { type: 'create', pageId, ...placement, kind: 'text', schemaVersion: 2 };
}

async function pages(by = userId) {
  const rows = await listPages(database.db, by);
  return new Map(rows.map((row) => [row.id, row]));
}

test('a command that arrives again does nothing, even at the same moment', async () => {
  const pageId = randomUUID();
  const commandId = randomUUID();
  const results = await Promise.all(
    Array.from({ length: 5 }, () => run(creation(pageId), userId, commandId)),
  );
  expect(results).toEqual(Array(5).fill({ applied: true }));
  await run({ type: 'delete', pageId });
  expect(await run(creation(pageId), userId, commandId)).toEqual({ applied: true });
  expect((await pages()).size).toBe(0);
});

test('an id that is already used is refused, and the page stays as it was', async () => {
  const pageId = await create();
  const stranger = await insertTestUser(database.db, 'Mallory');
  const otherTeam = await insertTestTeam(database.db, stranger);
  const change = { ...creation(pageId), workspaceId: otherTeam } as PageChange;
  expect(await run(change, stranger)).toEqual({ applied: false, reason: 'id-taken' });
  expect((await pages()).get(pageId)?.workspaceId).toBe(workspaceId);
});

test('restoring brings back what that deletion removed and nothing else', async () => {
  const trip = await create();
  const packing = await create(trip);
  const trains = await create(trip);
  await run({ type: 'delete', pageId: packing });
  await run({ type: 'delete', pageId: trip });
  expect((await pages()).size).toBe(0);
  await run({ type: 'restore', pageId: trip });
  expect([...(await pages()).keys()].sort()).toEqual([trip, trains].sort());
});

test('a page whose parent was deleted meanwhile goes to the top level', async () => {
  const trip = await create();
  const packing = await create(trip);
  await run({ type: 'delete', pageId: packing });
  await run({ type: 'delete', pageId: trip });
  const written = await create(trip);
  await run({ type: 'restore', pageId: packing });
  const list = await pages();
  expect(list.get(written)?.parentId).toBeNull();
  expect(list.get(packing)?.parentId).toBeNull();
});

test('two moves at the same moment cannot put pages inside each other', async () => {
  const [a, b] = [await create(), await create()];
  const results = await Promise.all([
    run({ type: 'move', pageId: a, parentId: b, sortKey: 'a0' }),
    run({ type: 'move', pageId: b, parentId: a, sortKey: 'a0' }),
  ]);
  expect(results.filter((result) => result.applied)).toHaveLength(1);
  expect(results).toContainEqual({ applied: false, reason: 'would-loop' });
});

describe('who may arrange pages', () => {
  test.each([
    ['owner', true],
    ['editor', true],
    ['viewer', false],
    [null, false],
  ] as const)('%s', async (role, allowed) => {
    const person = await insertTestUser(database.db, 'Person');
    await setTestRole(database.db, workspaceId, person, role);
    const pageId = await create();
    const changes: PageChange[] = [
      creation(randomUUID()),
      { type: 'move', pageId, parentId: null, sortKey: 'a1' },
      { type: 'delete', pageId },
      { type: 'restore', pageId },
    ];
    for (const change of changes) {
      const expected = allowed ? { applied: true } : { applied: false, reason: 'no-access' };
      expect(await run(change, person), change.type).toEqual(expected);
    }
  });

  test('an editor of one shared page may not move or delete it', async () => {
    const pageId = await create();
    const guest = await insertTestUser(database.db, 'Guest');
    await database.db
      .insertInto('page_members')
      .values({ page_id: pageId, user_id: guest, role: 'editor' })
      .execute();
    expect((await run({ type: 'delete', pageId }, guest)).applied).toBe(false);
    expect([...(await pages(guest)).values()]).toMatchObject([{ id: pageId, role: 'editor' }]);
  });
});

describe('the list for tasks without a note', () => {
  const taskList = (): PageChange => ({
    type: 'create',
    pageId: workspaceId,
    workspaceId,
    parentId: null,
    sortKey: 'a0',
    kind: 'tasks',
    schemaVersion: 3,
  });

  test('a second device that makes it too gets the same one', async () => {
    expect(await run(taskList())).toEqual({ applied: true });
    expect(await run(taskList())).toEqual({ applied: true });
    expect([...(await pages()).values()]).toMatchObject([{ id: workspaceId, kind: 'tasks' }]);
  });

  test('it cannot be deleted or moved, and notes cannot go inside', async () => {
    await run(taskList());
    const refused = { applied: false, reason: 'no-access' };
    expect(await run({ type: 'delete', pageId: workspaceId })).toEqual(refused);
    const note = await create(workspaceId);
    expect((await pages()).get(note)?.parentId).toBeNull();
    const move = { type: 'move', pageId: workspaceId, parentId: note, sortKey: 'a1' } as const;
    expect(await run(move)).toEqual(refused);
  });

  test('a workspace has no other task list', async () => {
    const other = { ...taskList(), pageId: randomUUID() } as PageChange;
    await expect(run(other)).rejects.toThrow(/task_list_id/);
  });
});
