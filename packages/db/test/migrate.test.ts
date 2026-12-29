import { sql } from 'kysely';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { migrate } from '../src/index';
import { createTestDatabase, type TestDatabase } from '../src/testing';

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.drop());

test('running migrations again changes nothing', async () => {
  expect(await migrate(database.url)).toEqual([]);
});

test('every migration can be undone and applied again', async () => {
  const undone = await migrate(database.url, { direction: 'down' });
  const tables = await sql<{ name: string }>`
    SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public'
  `.execute(database.db);
  expect(tables.rows.map((row) => row.name)).toEqual(['schema_migrations']);

  const applied = await migrate(database.url);
  expect(applied).toEqual(undone.toReversed());
});
