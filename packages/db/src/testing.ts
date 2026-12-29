import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { Client, DatabaseError, type Pool } from 'pg';
import { createDatabase, createPool, type Database } from './database';
import { migrate } from './migrate';
import type { AccessRole } from './schema';

const DEFAULT_TEST_SERVER = 'postgres://folio:folio@localhost:5432/postgres';

export interface TestDatabase {
  url: string;
  db: Database;
  pool: Pool;
  drop: () => Promise<void>;
}

/** A new, fully migrated database of its own, so test files can run at the same time. */
export async function createTestDatabase(): Promise<TestDatabase> {
  const serverUrl = process.env['TEST_DATABASE_URL'] ?? DEFAULT_TEST_SERVER;
  const name = `folio_test_${randomUUID().replaceAll('-', '')}`;
  await runOnServer(serverUrl, `CREATE DATABASE ${name}`);

  const url = new URL(serverUrl);
  url.pathname = `/${name}`;
  await migrate(url.href);

  const pool = createPool(url.href, (error) => {
    throw error;
  });
  const db = createDatabase(pool);
  return {
    url: url.href,
    db,
    pool,
    drop: async () => {
      await pool.end();
      await dropDatabase(serverUrl, name);
    },
  };
}

export async function insertTestUser(db: Database, name: string): Promise<string> {
  const id = randomUUID();
  await db
    .insertInto('user')
    .values({ id, name, email: `${id}@example.com`, emailVerified: true })
    .execute();
  return id;
}

/** A team workspace owned by this person. */
export async function insertTestTeam(db: Database, ownerId: string): Promise<string> {
  const { id } = await db
    .insertInto('workspaces')
    .values({ kind: 'team', name: 'Clinic team', created_by: ownerId })
    .returning('id')
    .executeTakeFirstOrThrow();
  await setTestRole(db, id, ownerId, 'owner');
  return id;
}

/** Adds someone to a workspace, changes their role, or with null removes them. */
export async function setTestRole(
  db: Database,
  workspaceId: string,
  userId: string,
  role: AccessRole | null,
): Promise<void> {
  if (role === null) {
    await db
      .deleteFrom('workspace_members')
      .where('workspace_id', '=', workspaceId)
      .where('user_id', '=', userId)
      .execute();
    return;
  }
  await db
    .insertInto('workspace_members')
    .values({ workspace_id: workspaceId, user_id: userId, role })
    .onConflict((conflict) => conflict.columns(['workspace_id', 'user_id']).doUpdateSet({ role }))
    .execute();
}

/** A device that gets this person's reminders. */
export async function insertTestSubscription(
  db: Database,
  userId: string,
  { endpoint = `https://push.example/${randomUUID()}`, p256dh = 'key', auth = 'secret' } = {},
): Promise<string> {
  const { id } = await db
    .insertInto('push_subscriptions')
    .values({ user_id: userId, endpoint, p256dh, auth, device_label: 'Chrome on Mac' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

const DATABASE_IN_USE = '55006';

/** Closed connections take a moment to disappear on the server, so this tries a few times. */
async function dropDatabase(serverUrl: string, name: string): Promise<void> {
  for (let attemptsLeft = 20; ; attemptsLeft -= 1) {
    try {
      await runOnServer(serverUrl, `DROP DATABASE ${name}`);
      return;
    } catch (error) {
      const inUse = error instanceof DatabaseError && error.code === DATABASE_IN_USE;
      if (!inUse || attemptsLeft === 0) throw error;
      await setTimeout(50);
    }
  }
}

async function runOnServer(url: string, statement: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}
