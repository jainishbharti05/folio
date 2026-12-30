import type { DatabaseClient as Client } from '@folio/db';
import {
  createTestDatabase,
  insertTestTeam,
  insertTestUser,
  type TestDatabase,
} from '@folio/db/testing';
import type { ObjectStore } from '@folio/server/object-store';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { countRows, listTables, replaceDatabase } from '../src/copy-database';
import { copyFiles, listFiles } from '../src/copy-files';

let here: TestDatabase;
let live: TestDatabase;
beforeEach(async () => {
  [here, live] = await Promise.all([createTestDatabase(), createTestDatabase()]);
});
afterEach(() => Promise.all([here.drop(), live.drop()]));

/** One of everything that is hard to copy. */
async function fill({ db, pool }: TestDatabase) {
  const user = await insertTestUser(db, 'Asha "क"');
  const team = await insertTestTeam(db, user);
  const [child, parent, post, revision, image] = Array.from({ length: 5 }, () => randomUUID());
  const page = `INSERT INTO pages (id, workspace_id, parent_id, sort_key, kind, schema_version, created_by)
    VALUES ($1, $2, $3, 'a0', 'text', 1, $4)`;
  await pool.query(page, [parent, team, null, user]);
  await pool.query(page, [child, team, parent, user]);
  await pool.query(
    'INSERT INTO page_updates (page_id, author_id, update) SELECT $1, $2, $3 FROM generate_series(1, 450)',
    [child, user, Buffer.from([0, 255, 92, 34])],
  );
  await pool.query(
    `INSERT INTO images (page_id, id, sha256, width, height, byte_size) VALUES ($1, $2, $3, 1, 1, 1)`,
    [child, image, Buffer.alloc(32, 7)],
  );
  await pool.query(
    `INSERT INTO posts (id, page_id, public_id, slug) VALUES ($1, $2, 'abcde12345', 'a')`,
    [post, child],
  );
  await pool.query(
    'INSERT INTO post_revisions (id, post_id, edit_count, files) VALUES ($1, $2, 9007199254740993, $3)',
    [revision, post, ['public/a/index.html']],
  );
  await pool.query('UPDATE posts SET current_revision_id = $1', [revision]);
  await pool.query(
    `INSERT INTO account ("id", "accountId", "providerId", "userId", "accessToken", "password", "updatedAt")
     VALUES ('1', '42', 'google', $1, 'token', NULL, now()), ('2', '43', 'credential', $1, NULL, 'hash', now())`,
    [user],
  );
  return { child, image };
}

async function withClients(work: (from: Client, to: Client) => Promise<void>) {
  const [from, to] = await Promise.all([here.pool.connect(), live.pool.connect()]);
  try {
    await work(from, to);
  } finally {
    from.release();
    to.release();
  }
}

test('the live database becomes the same, without tokens and passwords', async () => {
  await fill(here);
  await insertTestUser(live.db, 'Someone else');
  await withClients(async (from, to) => {
    await replaceDatabase(from, to);
    for (const table of await listTables(from)) {
      expect([table, await countRows(to, table)]).toEqual([table, await countRows(from, table)]);
      if (table === 'account') continue;
      const all = `SELECT t::text AS row FROM "${table}" t ORDER BY 1`;
      expect((await to.query(all)).rows).toEqual((await from.query(all)).rows);
    }
    const accounts = await to.query('SELECT "accountId", "accessToken", "password" FROM account');
    expect(accounts.rows).toEqual([{ accountId: '42', accessToken: null, password: null }]);
    const links = `SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
      WHERE contype = 'f' ORDER BY 1`;
    expect((await to.query(links)).rows).toEqual((await from.query(links)).rows);
    // New edits get ids after the copied ones.
    const added = await to.query<{ id: string }>(
      `INSERT INTO page_updates (page_id, update) SELECT page_id, update FROM page_updates LIMIT 1 RETURNING id`,
    );
    expect(Number(added.rows[0]?.id)).toBe(451);
  });
});

test('if a row does not fit, the live database stays as it was', async () => {
  await fill(here);
  await insertTestUser(live.db, 'Someone else');
  await live.pool.query('ALTER TABLE page_updates ADD CONSTRAINT none CHECK (false)');
  await withClients(async (from, to) => {
    await expect(replaceDatabase(from, to)).rejects.toThrow('none');
  });
  expect((await live.pool.query('SELECT name FROM "user"')).rows).toEqual([
    { name: 'Someone else' },
  ]);
});

test('files are copied, and posts get the address of the live site', async () => {
  const { child, image } = await fill(here);
  const names = await listFiles(here.pool);
  const small = `images/${child}/${image}/small.webp`;
  expect(names).toContain(small);
  expect(names).toHaveLength(3);
  const files = new Map([
    [small, 'picture'],
    [
      'public/a/index.html',
      '<a href="http://localhost:8081/p/x">x</a> http://localhost:8080 is mine',
    ],
  ]);
  const copied = new Map<string, [string, string]>();
  const unused = () => Promise.reject(new Error('Not used'));
  const from: ObjectStore = {
    get: (name) => Promise.resolve(files.has(name) ? Buffer.from(files.get(name) ?? '') : null),
    put: unused,
    delete: unused,
  };
  const to: ObjectStore = {
    get: unused,
    put: (name, body, type) => {
      copied.set(name, [Buffer.from(body).toString(), type]);
      return Promise.resolve();
    },
    delete: unused,
  };
  const missing = await copyFiles(names, from, to, 'https://live.example');
  expect(missing).toEqual([`images/${child}/${image}/large.webp`]);
  expect(copied.get(small)).toEqual(['picture', 'image/webp']);
  expect(copied.get('public/a/index.html')).toEqual([
    '<a href="https://live.example/p/x">x</a> http://localhost:8080 is mine',
    'text/html; charset=utf-8',
  ]);
});
