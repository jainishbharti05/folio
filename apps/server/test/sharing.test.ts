import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { pageListSchema, type GuestRole, type Sharing } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import * as Y from 'yjs';
import { TestClient } from './sync-client';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let ben: Person;
let pageId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database);
  await app.listen({ host: '127.0.0.1', port: 0 });
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  const account = await app.inject({ url: '/api/account', headers: { cookie: asha.cookie } });
  const [workspace] = account.json<{ workspaces: { id: string }[] }>().workspaces;
  pageId = randomUUID();
  await post(asha, '/api/page-commands', {
    id: randomUUID(),
    change: {
      type: 'create',
      pageId,
      workspaceId: workspace?.id,
      parentId: null,
      sortKey: 'a0',
      kind: 'text',
      schemaVersion: 1,
    },
  });
});

async function post(person: Person, url: string, payload: object = {}) {
  const headers = { origin: ORIGIN, cookie: person.cookie };
  const response = await app.inject({ method: 'POST', url, headers, payload });
  return { status: response.statusCode, body: response.json<unknown>() };
}

const add = (email: string, role: GuestRole) =>
  post(asha, `/api/pages/${pageId}/people`, { email, role });

async function pageOf(person: Person) {
  const response = await app.inject({ url: '/api/pages', headers: { cookie: person.cookie } });
  return pageListSchema.parse(response.json()).pages.find(({ id }) => id === pageId);
}

async function readSharing(): Promise<Sharing> {
  const url = `/api/pages/${pageId}/sharing`;
  return (await app.inject({ url, headers: { cookie: asha.cookie } })).json<Sharing>();
}

const connect = (person: Person) =>
  TestClient.start({
    port: (app.server.address() as AddressInfo).port,
    origin: ORIGIN,
    cookie: person.cookie,
  });

/** Signs up with this address. Only `verified` says that it is really theirs. */
async function signUp(name: string, email: string, verified: boolean): Promise<Person> {
  const { db } = database;
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-up/email',
    headers: { origin: ORIGIN },
    payload: { name, email, password: randomUUID() },
  });
  const { id } = response.json<{ user: { id: string } }>().user;
  await db.updateTable('user').set({ emailVerified: verified }).where('id', '=', id).execute();
  const cookie = response.cookies.map((one) => `${one.name}=${one.value}`).join('; ');
  return { id, cookie };
}

test('a note is shared with an address, and both see who it is shared with', async () => {
  expect((await pageOf(asha))?.people).toEqual([]);
  const listening = await connect(ben);
  expect(await add(' Ben@Example.com ', 'viewer')).toEqual({
    status: 200,
    body: { result: 'added' },
  });
  await listening.next('list-changed');
  listening.close();
  const people = [
    { id: asha.id, name: 'Asha Rao', role: 'owner' },
    { id: ben.id, name: 'Ben Okafor', role: 'viewer' },
  ];
  expect(await pageOf(ben)).toMatchObject({ role: 'viewer', people });
  expect(await pageOf(asha)).toMatchObject({ role: 'owner', people });
  expect(await readSharing()).toEqual({
    people: [
      { ...people[0], email: 'asha@example.com', canChange: false },
      { ...people[1], email: 'ben@example.com', canChange: true },
    ],
    waiting: [],
    invites: [],
    publicPath: null,
  });
  // Adding someone again can raise their role, and never lowers it.
  expect((await add('ben@example.com', 'editor')).body).toEqual({ result: 'added' });
  expect((await add('ben@example.com', 'viewer')).body).toEqual({ result: 'has-access' });
  expect((await add('asha@example.com', 'viewer')).body).toEqual({ result: 'has-access' });
  expect((await pageOf(ben))?.role).toBe('editor');
  expect((await add('ben', 'viewer')).status).toBe(400);
  expect((await add('ben@example.com', 'owner' as GuestRole)).status).toBe(400);
});

test('someone without an account gets in when they sign in with the address', async () => {
  const email = `sunita-${randomUUID()}@clinic.test`;
  expect((await add(email.toUpperCase(), 'viewer')).body).toEqual({ result: 'waiting' });
  await add(email, 'editor');
  expect((await readSharing()).waiting).toEqual([{ email, role: 'editor' }]);

  const sunita = await signUp('Sunita Iyer', email, true);
  await app.inject({ url: '/api/account', headers: { cookie: sunita.cookie } });
  expect((await pageOf(sunita))?.role).toBe('editor');
  expect(await readSharing()).toMatchObject({ people: [{}, { email }], waiting: [] });

  // Once taken away, signing in again doesn't bring it back.
  await post(asha, `/api/pages/${pageId}/people/${sunita.id}`, { role: null });
  await app.inject({ url: '/api/account', headers: { cookie: sunita.cookie } });
  expect(await pageOf(sunita)).toBeUndefined();
});

test('an address that nobody verified gets nothing, and waiting can be stopped', async () => {
  const email = `sunita-${randomUUID()}@clinic.test`;
  const pretender = await signUp('Not Sunita', email, false);
  expect((await add(email, 'viewer')).body).toEqual({ result: 'waiting' });
  await app.inject({ url: '/api/account', headers: { cookie: pretender.cookie } });
  expect(await pageOf(pretender)).toBeUndefined();

  await post(asha, `/api/pages/${pageId}/waiting/remove`, { email });
  expect((await readSharing()).waiting).toEqual([]);
  await database.db
    .updateTable('user')
    .set({ emailVerified: true })
    .where('id', '=', pretender.id)
    .execute();
  await app.inject({ url: '/api/account', headers: { cookie: pretender.cookie } });
  expect(await pageOf(pretender)).toBeUndefined();
});

test('a team also waits for people', async () => {
  const created = await post(asha, '/api/teams', { name: 'Clinic team', cover: null });
  const { id } = created.body as { id: string };
  const email = `ravi-${randomUUID()}@clinic.test`;
  await post(asha, `/api/teams/${id}/people`, { email, role: 'editor' });
  const ravi = await signUp('Ravi Nair', email, true);
  await app.inject({ url: '/api/account', headers: { cookie: ravi.cookie } });
  const response = await app.inject({ url: '/api/pages', headers: { cookie: ravi.cookie } });
  const { workspaces } = pageListSchema.parse(response.json());
  expect(workspaces.find((workspace) => workspace.id === id)?.role).toBe('editor');
});

test('a role that changes while the note is open counts from the next edit', async () => {
  await add('ben@example.com', 'editor');
  const client = await connect(ben);
  expect(await client.open(pageId)).toMatchObject({ role: 'editor' });

  await post(asha, `/api/pages/${pageId}/people/${ben.id}`, { role: 'viewer' });
  expect(await client.next('role')).toEqual({ type: 'role', pageId, role: 'viewer' });
  const doc = new Y.Doc();
  doc.getText('title').insert(0, 'Mine');
  client.send({ type: 'update', pageId, seq: 1, update: Y.encodeStateAsUpdate(doc) });
  expect(await client.next('reject')).toMatchObject({ reason: 'role' });

  await post(asha, `/api/pages/${pageId}/people/${ben.id}`, { role: null });
  expect(await client.next('role')).toEqual({ type: 'role', pageId, role: null });
  client.close();
  expect(await pageOf(ben)).toBeUndefined();
});

test('someone can leave a note that is shared with them', async () => {
  await add('ben@example.com', 'viewer');
  expect((await post(ben, `/api/pages/${pageId}/people/${ben.id}`, { role: null })).status).toBe(
    200,
  );
  expect(await pageOf(ben)).toBeUndefined();
  // But not raise their own role on the way.
  await add('ben@example.com', 'viewer');
  expect((await post(ben, `/api/pages/${pageId}/people/${ben.id}`, { role: 'owner' })).status).toBe(
    403,
  );
});
