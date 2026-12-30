import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { pageListSchema, type CreatedInvite, type Role, type Sharing } from '@folio/protocol';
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

async function post(person: Person | null, url: string, payload: object = {}) {
  const headers = { origin: ORIGIN, ...(person && { cookie: person.cookie }) };
  const response = await app.inject({ method: 'POST', url, headers, payload });
  return { status: response.statusCode, body: response.json<unknown>() };
}

async function invite(role: 'viewer' | 'editor' = 'editor'): Promise<CreatedInvite> {
  return (await post(asha, `/api/pages/${pageId}/invites`, { role })).body as CreatedInvite;
}

const accept = (person: Person, token: string) => post(person, '/api/invites/accept', { token });
const look = async (token: string) => (await post(null, '/api/invites/look', { token })).body;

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

test('someone joins with a link, and both see who the note is shared with', async () => {
  expect((await pageOf(asha))?.people).toEqual([]);
  const { token, id } = await invite('viewer');
  expect(await look(token)).toEqual({
    state: 'open',
    type: 'page',
    name: '',
    cover: null,
    role: 'viewer',
    invitedBy: 'Asha Rao',
  });
  expect(await pageOf(ben)).toBeUndefined();

  const listening = await connect(asha);
  expect(await accept(ben, token)).toEqual({ status: 200, body: { type: 'page', id: pageId } });
  await listening.next('list-changed');
  listening.close();
  const people = [
    { id: asha.id, name: 'Asha Rao', role: 'owner' },
    { id: ben.id, name: 'Ben Okafor', role: 'viewer' },
  ];
  expect(await pageOf(ben)).toMatchObject({ role: 'viewer', people });
  expect(await pageOf(asha)).toMatchObject({ role: 'owner', people });
  expect(await readSharing()).toMatchObject({
    people: [
      { name: 'Asha Rao', role: 'owner', canChange: false },
      { name: 'Ben Okafor', email: 'ben@example.com', role: 'viewer', canChange: true },
    ],
    invites: [{ id, role: 'viewer' }],
  });
});

test('the token is not in the database, and the link lasts a week', async () => {
  const { token, id, expiresAt } = await invite();
  const row = await database.db
    .selectFrom('invites')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirstOrThrow();
  expect(row.token_hash.toString('base64url')).not.toBe(token);
  const days = (Date.parse(expiresAt) - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(6.99);
  expect(days).toBeLessThan(7.01);
});

test('a second link never lowers a role, and a stronger one raises it', async () => {
  const [viewer, editor] = [await invite('viewer'), await invite('editor')];
  await accept(ben, viewer.token);
  await accept(ben, editor.token);
  expect((await pageOf(ben))?.role).toBe('editor');
  await accept(ben, viewer.token);
  expect((await pageOf(ben))?.role).toBe('editor');
  // Opening one's own link changes nothing.
  expect((await accept(asha, viewer.token)).status).toBe(200);
  expect((await readSharing()).people).toHaveLength(2);
});

test('expired, revoked and made up links let nobody in, and access already given stays', async () => {
  const { db } = database;
  const [revoked, expired] = [await invite(), await invite()];
  await accept(ben, revoked.token);
  await post(asha, `/api/invites/${revoked.id}/revoke`);
  await db
    .updateTable('invites')
    .set({ expires_at: new Date(Date.now() - 1_000) })
    .where('id', '=', expired.id)
    .execute();
  expect((await pageOf(ben))?.role).toBe('editor');
  expect((await readSharing()).invites).toEqual([]);

  await post(asha, `/api/pages/${pageId}/people/${ben.id}`, { role: null });
  for (const { token } of [revoked, expired]) {
    expect(await look(token)).toEqual({ state: 'ended', invitedBy: 'Asha Rao' });
    expect((await accept(ben, token)).status).toBe(410);
  }
  expect(await look('a'.repeat(43))).toEqual({ state: 'unknown' });
  expect((await accept(ben, 'a'.repeat(43))).status).toBe(410);
  expect(await pageOf(ben)).toBeUndefined();
});

test('trying out tokens is stopped after 20 a minute', async () => {
  const own = createTestApp(database);
  const tryOne = async () => {
    const response = await own.inject({
      method: 'POST',
      url: '/api/invites/look',
      headers: { origin: ORIGIN },
      payload: { token: 'b'.repeat(43) },
    });
    return response.statusCode;
  };
  const statuses: number[] = [];
  for (let count = 0; count < 45; count += 1) statuses.push(await tryOne());
  await own.close();
  // A new minute may start on the way.
  expect(statuses.slice(0, 20)).toEqual(Array(20).fill(200));
  expect(statuses).toContain(429);
});

test('an owner who is made less loses the links they made', async () => {
  const { token } = await invite('editor');
  await accept(ben, token);
  const setRole = (role: Role) => post(asha, `/api/pages/${pageId}/people/${ben.id}`, { role });
  await setRole('owner');
  const made = await post(ben, `/api/pages/${pageId}/invites`, { role: 'viewer' });
  expect(made.status).toBe(200);
  const { token: theirs } = made.body as CreatedInvite;
  expect(await look(theirs)).toMatchObject({ state: 'open', invitedBy: 'Ben Okafor' });
  await setRole('viewer');
  expect(await look(theirs)).toMatchObject({ state: 'ended' });
  // Asha owns the workspace, so nobody can take the note away from her.
  await setRole('owner');
  const against = await post(ben, `/api/pages/${pageId}/people/${asha.id}`, { role: null });
  expect(against.status).toBe(404);
});

test('a role that changes while the note is open counts from the next edit', async () => {
  const { token } = await invite('editor');
  await accept(ben, token);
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
  const { token } = await invite('viewer');
  await accept(ben, token);
  expect((await post(ben, `/api/pages/${pageId}/people/${ben.id}`, { role: null })).status).toBe(
    200,
  );
  expect(await pageOf(ben)).toBeUndefined();
  // But not raise their own role on the way.
  await accept(ben, token);
  expect((await post(ben, `/api/pages/${pageId}/people/${ben.id}`, { role: 'owner' })).status).toBe(
    403,
  );
});
