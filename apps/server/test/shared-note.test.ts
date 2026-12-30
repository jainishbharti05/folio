import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { getBody, getTitle } from '@folio/document';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import * as Y from 'yjs';
import { withoutSecret } from '../src/api/shared-note-routes';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let doc: Y.Doc;
let pageId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database);
  asha = await signIn(app, 'asha');
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  pageId = randomUUID();
  doc = new Y.Doc();
  const workspace = await database.db
    .selectFrom('workspaces')
    .select('id')
    .where('created_by', '=', asha.id)
    .executeTakeFirstOrThrow();
  await database.db
    .insertInto('pages')
    .values({
      id: pageId,
      workspace_id: workspace.id,
      sort_key: 'a0',
      kind: 'text',
      schema_version: 1,
      created_by: asha.id,
    })
    .execute();
});

async function edit(change: () => void): Promise<void> {
  const before = Y.encodeStateVector(doc);
  change();
  const update = Buffer.from(Y.encodeStateAsUpdate(doc, before));
  await database.db.insertInto('page_updates').values({ page_id: pageId, update }).execute();
}

async function turn(isOn: boolean): Promise<string | null> {
  const headers = { origin: ORIGIN, cookie: asha.cookie };
  const url = `/api/pages/${pageId}/public-link`;
  await app.inject({ method: 'POST', url, headers, payload: { isOn } });
  const response = await app.inject({ url: `/api/pages/${pageId}/sharing`, headers });
  return response.json<{ publicPath: string | null }>().publicPath;
}

/** Without a cookie, as anyone would. */
const read = (path: string | null) => app.inject({ url: path ?? '/s/none' });

test('anyone with the address reads the note as it is now', async () => {
  await edit(() => getTitle(doc).insert(0, 'Trip to <Hampi>'));
  const path = await turn(true);
  const first = await read(path);
  expect(first.statusCode).toBe(200);
  expect(first.body).toContain('Trip to &lt;Hampi&gt;</h1>');
  expect(first.body).toContain('Shared by Asha Rao');
  expect(first.body).not.toContain('<script');
  expect(first.headers).toMatchObject({
    'cache-control': 'private, no-store',
    'referrer-policy': 'no-referrer',
    'x-robots-tag': 'noindex, nofollow',
  });

  await edit(() => {
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText('Night train')]);
    getBody(doc).push([paragraph]);
  });
  expect((await read(path)).body).toContain('Night train');
  // Turning it on again keeps the address that people have.
  expect(await turn(true)).toBe(path);
});

test('the address ends when it is turned off, and never comes back', async () => {
  const first = await turn(true);
  expect(await turn(false)).toBeNull();
  expect((await read(first)).statusCode).toBe(404);
  const second = await turn(true);
  expect(second).not.toBe(first);
  expect((await read(first)).statusCode).toBe(404);
  expect((await read(second)).statusCode).toBe(200);
  expect((await read(`${second}/images/${randomUUID()}`)).statusCode).toBe(404);

  await database.db
    .updateTable('pages')
    .set({ deleted_at: new Date(), deleted_with: pageId })
    .where('id', '=', pageId)
    .execute();
  expect((await read(second)).statusCode).toBe(404);
});

test('the secret part of an address stays out of the logs', () => {
  const path = `/s/${'a'.repeat(22)}`;
  expect(withoutSecret(path)).toBe('/s/hidden');
  expect(withoutSecret(`${path}/images/1?size=small`)).toBe('/s/hidden/images/1?size=small');
  expect(withoutSecret('/p/website-move-abcdefghij')).toBe('/p/website-move-abcdefghij');
});
