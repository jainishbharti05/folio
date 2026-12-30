import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { pageListSchema, type CreatedInvite, type Sharing } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let ben: Person;
let teamId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database);
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  const created = await post(asha, '/api/teams', { name: 'Clinic team', cover: null });
  teamId = (created.body as { id: string }).id;
});

async function post(person: Person | null, url: string, payload: object = {}) {
  const headers = { origin: ORIGIN, ...(person && { cookie: person.cookie }) };
  const response = await app.inject({ method: 'POST', url, headers, payload });
  return { status: response.statusCode, body: response.json<unknown>() };
}

async function invite(role: 'viewer' | 'editor' = 'editor'): Promise<CreatedInvite> {
  return (await post(asha, `/api/teams/${teamId}/invites`, { role })).body as CreatedInvite;
}

const accept = (person: Person, token: string) => post(person, '/api/invites/accept', { token });
const look = async (token: string) => (await post(null, '/api/invites/look', { token })).body;

async function roleOf(person: Person) {
  const response = await app.inject({ url: '/api/pages', headers: { cookie: person.cookie } });
  return pageListSchema.parse(response.json()).workspaces.find(({ id }) => id === teamId)?.role;
}

async function readSharing(): Promise<Sharing> {
  const url = `/api/teams/${teamId}/sharing`;
  return (await app.inject({ url, headers: { cookie: asha.cookie } })).json<Sharing>();
}

test('someone sees what a link is for, and joins the team with it', async () => {
  const { token, id } = await invite('viewer');
  expect(await look(token)).toEqual({
    state: 'open',
    name: 'Clinic team',
    cover: null,
    role: 'viewer',
    invitedBy: 'Asha Rao',
  });
  expect(await roleOf(ben)).toBeUndefined();
  expect(await accept(ben, token)).toEqual({ status: 200, body: { teamId } });
  expect(await roleOf(ben)).toBe('viewer');
  expect((await readSharing()).invites).toMatchObject([{ id, role: 'viewer' }]);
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
  expect(await roleOf(ben)).toBe('editor');
  await accept(ben, viewer.token);
  expect(await roleOf(ben)).toBe('editor');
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
  expect(await roleOf(ben)).toBe('editor');
  expect((await readSharing()).invites).toEqual([]);

  await post(asha, `/api/teams/${teamId}/people/${ben.id}`, { role: null });
  for (const { token } of [revoked, expired]) {
    expect(await look(token)).toEqual({ state: 'ended', invitedBy: 'Asha Rao' });
    expect((await accept(ben, token)).status).toBe(410);
  }
  expect(await look('a'.repeat(43))).toEqual({ state: 'unknown' });
  expect((await accept(ben, 'a'.repeat(43))).status).toBe(410);
  expect(await roleOf(ben)).toBeUndefined();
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
