import { Kysely, PostgresDialect } from 'kysely';
import { Pool, type PoolClient } from 'pg';
import type { Schema } from './schema';

export type Database = Kysely<Schema>;
export type DatabasePool = Pool;
export type DatabaseClient = PoolClient;

/**
 * `onIdleError` hears about idle connections that break, for example when Postgres restarts.
 * The pool replaces them by itself. Without a listener, Node would stop the process.
 */
export function createPool(connectionString: string, onIdleError: (error: Error) => void): Pool {
  const pool = new Pool({ connectionString });
  pool.on('error', onIdleError);
  return pool;
}

export function createDatabase(pool: Pool): Database {
  return new Kysely<Schema>({ dialect: new PostgresDialect({ pool }) });
}
