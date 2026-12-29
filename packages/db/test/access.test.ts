import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { getEffectiveRole, type AccessRole } from '../src/index';
import { createTestDatabase, insertTestUser, type TestDatabase } from '../src/testing';

let database: TestDatabase;
let ownerId: string;
let workspaceId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  ownerId = await insertTestUser(database.db, 'Owner');
  const workspace = await database.db
    .insertInto('workspaces')
    .values({ kind: 'team', name: 'Clinic team', created_by: ownerId })
    .returning('id')
    .executeTakeFirstOrThrow();
  workspaceId = workspace.id;
});
afterAll(() => database.drop());

async function createPage(): Promise<string> {
  const id = randomUUID();
  await database.db
    .insertInto('pages')
    .values({
      id,
      workspace_id: workspaceId,
      sort_key: 'a0',
      kind: 'text',
      schema_version: 1,
      created_by: ownerId,
    })
    .execute();
  return id;
}

interface Membership {
  team: AccessRole | null;
  page: AccessRole | null;
}

async function createPerson(pageId: string, membership: Membership): Promise<string> {
  const { db } = database;
  const userId = await insertTestUser(db, 'Person');
  if (membership.team) {
    await db
      .insertInto('workspace_members')
      .values({ workspace_id: workspaceId, user_id: userId, role: membership.team })
      .execute();
  }
  if (membership.page) {
    await db
      .insertInto('page_members')
      .values({ page_id: pageId, user_id: userId, role: membership.page })
      .execute();
  }
  return userId;
}

describe('effective role', () => {
  const strength = [null, 'viewer', 'editor', 'owner'] as const;
  const everyPair = strength.flatMap((team) => strength.map((page) => ({ team, page })));

  test.each(everyPair)('team $team and page $page: the stronger wins', async (membership) => {
    const pageId = await createPage();
    const userId = await createPerson(pageId, membership);
    const stronger = Math.max(strength.indexOf(membership.team), strength.indexOf(membership.page));
    expect(await getEffectiveRole(database.db, pageId, userId)).toBe(strength[stronger]);
  });

  test('a page shared with someone gives nothing on other pages', async () => {
    const shared = await createPage();
    const other = await createPage();
    const userId = await createPerson(shared, { team: null, page: 'editor' });
    expect(await getEffectiveRole(database.db, other, userId)).toBeNull();
  });

  test('nobody has a role on a deleted page or a page that does not exist', async () => {
    const pageId = await createPage();
    const userId = await createPerson(pageId, { team: 'owner', page: null });
    await database.db
      .updateTable('pages')
      .set({ deleted_at: new Date(), deleted_with: pageId })
      .where('id', '=', pageId)
      .execute();
    expect(await getEffectiveRole(database.db, pageId, userId)).toBeNull();
    expect(await getEffectiveRole(database.db, randomUUID(), userId)).toBeNull();
  });
});
