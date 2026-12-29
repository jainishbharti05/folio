import { afterAll, beforeAll, expect, test } from 'vitest';
import { ensurePersonalWorkspace, listWorkspaces } from '../src/index';
import { createTestDatabase, insertTestUser, type TestDatabase } from '../src/testing';

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.drop());

test('signing in on several devices at once makes one personal workspace', async () => {
  const userId = await insertTestUser(database.db, 'Asha');
  await Promise.all(Array.from({ length: 8 }, () => ensurePersonalWorkspace(database.db, userId)));
  expect(await listWorkspaces(database.db, userId)).toEqual([
    { id: expect.any(String), kind: 'personal', name: 'My notes', role: 'owner' },
  ]);
});

test('people see only workspaces they belong to, their own first', async () => {
  const { db } = database;
  const ben = await insertTestUser(db, 'Ben');
  const stranger = await insertTestUser(db, 'Stranger');
  await ensurePersonalWorkspace(db, ben);
  await ensurePersonalWorkspace(db, stranger);
  const team = await db
    .insertInto('workspaces')
    .values({ kind: 'team', name: 'Clinic team', created_by: stranger })
    .returning('id')
    .executeTakeFirstOrThrow();
  await db
    .insertInto('workspace_members')
    .values({ workspace_id: team.id, user_id: ben, role: 'viewer' })
    .execute();

  const names = (await listWorkspaces(db, ben)).map((workspace) => workspace.name);
  expect(names).toEqual(['My notes', 'Clinic team']);
});
