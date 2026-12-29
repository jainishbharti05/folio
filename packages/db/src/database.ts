import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import type { Schema } from './schema';

export type Database = Kysely<Schema>;

export function createPool(connectionString: string): Pool {
  return new Pool({ connectionString });
}

/** Destroying the returned database also closes the pool. */
export function createDatabase(pool: Pool): Database {
  return new Kysely<Schema>({ dialect: new PostgresDialect({ pool }) });
}
