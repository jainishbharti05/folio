import { randomUUID } from 'node:crypto';
import { Client, type Pool } from 'pg';
import { createDatabase, createPool, type Database } from './database';
import { migrate } from './migrate';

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

  const pool = createPool(url.href);
  const db = createDatabase(pool);
  return {
    url: url.href,
    db,
    pool,
    drop: async () => {
      await db.destroy();
      await runOnServer(serverUrl, `DROP DATABASE ${name} WITH (FORCE)`);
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

async function runOnServer(url: string, statement: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}
