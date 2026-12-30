import type { DatabaseClient as Client } from '@folio/db';

const ROWS_PER_STEP = 200;

/** Tied to one server: its sign-ins, and the devices that know its push key. */
const LEFT_OUT = [
  'schema_migrations',
  'session',
  'verification',
  'push_subscriptions',
  'notification_deliveries',
];

/** What Google and GitHub gave this computer stays here, and so do the test people's passwords. */
const ACCOUNTS = `
  SELECT "id", "accountId", "providerId", "userId", "scope", "createdAt", "updatedAt"
  FROM account WHERE "providerId" <> 'credential'`;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

const sourceOf = (table: string) =>
  table === 'account' ? `(${ACCOUNTS}) AS source` : `${quote(table)} AS source`;

export async function listTables(client: Client): Promise<string[]> {
  const { rows } = await client.query<{ name: string }>(
    `SELECT tablename AS name FROM pg_tables
     WHERE schemaname = 'public' AND tablename <> ALL ($1) ORDER BY tablename`,
    [LEFT_OUT],
  );
  return rows.map(({ name }) => name);
}

export async function countRows(client: Client, table: string): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM ${sourceOf(table)}`,
  );
  return rows[0]?.count ?? 0;
}

/** Rows fit only if both databases have the same tables. */
export async function checkSameMigrations(from: Client, to: Client): Promise<void> {
  const list = async (client: Client) => {
    const query = 'SELECT name FROM schema_migrations ORDER BY name';
    const { rows } = await client.query<{ name: string }>(query);
    return rows.map(({ name }) => name).join(', ');
  };
  const [here, there] = await Promise.all([list(from), list(to)]);
  if (here !== there) {
    throw new Error(`The databases differ.\nHere: ${here}\nLive: ${there}\nRun pnpm db:migrate.`);
  }
}

/** Replaces everything in `to`, or changes nothing at all if something goes wrong. */
export async function replaceDatabase(from: Client, to: Client): Promise<void> {
  const tables = await listTables(from);
  await to.query('BEGIN');
  try {
    // Pages point at pages, and posts and their versions at each other, so no order would fit.
    // Adding the constraints again at the end checks every row.
    const { rows: links } = await to.query<{ table: string; name: string; definition: string }>(
      `SELECT conrelid::regclass::text AS table, conname AS name,
         pg_get_constraintdef(oid) AS definition
       FROM pg_constraint WHERE contype = 'f' AND connamespace = 'public'::regnamespace`,
    );
    const everyTable = [...tables, ...LEFT_OUT.filter((name) => name !== 'schema_migrations')];
    await to.query(`TRUNCATE ${everyTable.map(quote).join(', ')}`);
    for (const { table, name } of links) {
      await to.query(`ALTER TABLE ${table} DROP CONSTRAINT ${quote(name)}`);
    }
    for (const table of tables) await copyRows(from, to, table);
    for (const { table, name, definition } of links) {
      await to.query(`ALTER TABLE ${table} ADD CONSTRAINT ${quote(name)} ${definition}`);
    }
    await to.query('COMMIT');
  } catch (error) {
    await to.query('ROLLBACK');
    throw error;
  }
}

/** As JSON that JavaScript never reads, so no number or date loses precision. */
async function copyRows(from: Client, to: Client, table: string): Promise<void> {
  const name = quote(table);
  for (let offset = 0; ; offset += ROWS_PER_STEP) {
    const order = table === 'account' ? '"id"' : 'ctid';
    const { rows } = await from.query<{ data: string | null }>(
      `SELECT json_agg(step)::text AS data FROM (
         SELECT * FROM ${sourceOf(table)} ORDER BY ${order}
         LIMIT ${ROWS_PER_STEP} OFFSET ${offset}
       ) AS step`,
    );
    const data = rows[0]?.data;
    if (!data) break;
    await to.query(
      `INSERT INTO ${name} OVERRIDING SYSTEM VALUE
       SELECT * FROM json_populate_recordset(NULL::${name}, $1::json)`,
      [data],
    );
  }
  const { rows: counters } = await to.query<{ column: string }>(
    `SELECT column_name AS column FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1 AND is_identity = 'YES'`,
    [table],
  );
  for (const { column } of counters) {
    await to.query(
      `SELECT setval(pg_get_serial_sequence($1, $2),
         (SELECT coalesce(max(${quote(column)}), 0) + 1 FROM ${name}), false)`,
      [name, column],
    );
  }
}
