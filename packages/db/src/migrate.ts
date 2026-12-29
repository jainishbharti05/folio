import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

const MIGRATIONS_DIR = fileURLToPath(new URL('../migrations', import.meta.url));

export interface MigrateOptions {
  direction?: 'up' | 'down';
  /** How many migrations to run. Every pending one by default. */
  count?: number;
  log?: (message: string) => void;
}

function ignore(): void {
  // Callers that want progress pass their own log function.
}

/** Returns the names of the migrations that ran. An advisory lock keeps two runs apart. */
export async function migrate(
  databaseUrl: string,
  options: MigrateOptions = {},
): Promise<string[]> {
  const { direction = 'up', count = Number.POSITIVE_INFINITY, log = ignore } = options;
  const applied = await runner({
    databaseUrl,
    dir: MIGRATIONS_DIR,
    migrationsTable: 'schema_migrations',
    direction,
    count,
    log,
  });
  return applied.map((migration) => migration.name);
}
