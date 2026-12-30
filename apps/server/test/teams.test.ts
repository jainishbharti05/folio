import { projectPage } from '@folio/db';
import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { pageListSchema, type CreatedInvite, type Role } from '@folio/protocol';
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
let teamId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database);
  await app.listen({ host: '127.0.0.1', port: 0 });
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
  for (const { cookie } of [asha, ben])
    await app.inject({ url: '/api/account', headers: { cookie } });
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  const created = await post(asha, '/api/teams', { name: ' Clinic team ', cover: null });
  teamId = (created.body as { id: string }).id;
});

async function post(person: Person, url: string, payload: object = {}) {
  const headers = { origin: ORIGIN, cookie: person.cookie };
  const response = await app.inject({ method: 'POST', url, headers, payload });
  return { status: response.statusCode, body: response.json<unknown>() };
}

async function join(person: Person, role: 'viewer' | 'editor'): Promise<void> {
  const { token } = (await post(asha, `/api/teams/${teamId}/invites`, { role }))
    .body as CreatedInvite;
  const { status, body } = await post(person, '/api/invites/accept', { token });
  expect({ status, body }).toEqual({ status: 200, body: { type: 'team', id: teamId } });
}

const setRole = (by: Person, person: Person, role: Role | null) =>
  post(by, `/api/teams/${teamId}/people/${person.id}`, { role });

async function listFor(person: Person) {
  const response = await app.inject({ url: '/api/pages', headers: { cookie: person.cookie } });
  const { workspaces, pages } = pageListSchema.parse(response.json());
  return {
    team: workspaces.find(({ id }) => id === teamId),
    personal: workspaces.find(({ kind }) => kind === 'personal')?.id ?? '',
    find: (pageId: string) => pages.find(({ id }) => id === pageId),
  };
}

async function createPage(person: Person, workspaceId: string, parentId: string | null = null) {
  const pageId = randomUUID();
  const change = { pageId, workspaceId, parentId, sortKey: 'a0', kind: 'text', schemaVersion: 1 };
  const command = { id: randomUUID(), change: { type: 'create', ...change } };
  const { body } = await post(person, '/api/page-commands', command);
  return { pageId, applied: (body as { applied: boolean }).applied };
}

const connect = (person: Person) =>
  TestClient.start({
    port: (app.server.address() as AddressInfo).port,
    origin: ORIGIN,
    cookie: person.cookie,
  });

test('members get the notes of the team, and only editors can add to them', async () => {
  const { pageId } = await createPage(asha, teamId);
  expect((await listFor(asha)).team).toMatchObject({
    name: 'Clinic team',
    role: 'owner',
    people: [{ id: asha.id, name: 'Asha Rao', role: 'owner' }],
  });
  await join(ben, 'viewer');
  const list = await listFor(ben);
  expect(list.find(pageId)).toMatchObject({ role: 'viewer', people: [] });
  expect(list.team?.people.map(({ role }) => role)).toEqual(['owner', 'viewer']);
  expect((await createPage(ben, teamId)).applied).toBe(false);
  await setRole(asha, ben, 'editor');
  expect((await createPage(ben, teamId)).applied).toBe(true);
});

test('someone who is removed loses open notes at once, but not a note shared on its own', async () => {
  const [{ pageId }, shared] = [await createPage(asha, teamId), await createPage(asha, teamId)];
  await join(ben, 'editor');
  const { token } = (await post(asha, `/api/pages/${shared.pageId}/invites`, { role: 'viewer' }))
    .body as CreatedInvite;
  // As an editor of the team, Ben has a stronger role already. So this adds nothing.
  await post(ben, '/api/invites/accept', { token });
  const phone = await connect(ben);
  const stateVector = Y.encodeStateVector(new Y.Doc());
  phone.send({ type: 'open', pageId, mode: 'live', stateVector });
  await phone.next('state');

  await setRole(asha, ben, null);
  expect(await phone.next('role')).toMatchObject({ pageId, role: null });
  phone.close();
  expect((await listFor(ben)).team).toBeUndefined();
  expect((await listFor(ben)).find(pageId)).toBeUndefined();

  await post(ben, '/api/invites/accept', { token });
  expect((await listFor(ben)).find(shared.pageId)?.role).toBe('viewer');
  expect((await listFor(ben)).find(pageId)).toBeUndefined();
});

test('a team always keeps an owner, also when two leave at once', async () => {
  expect((await setRole(asha, asha, null)).status).toBe(409);
  expect((await setRole(asha, asha, 'editor')).status).toBe(409);
  await join(ben, 'editor');
  await setRole(asha, ben, 'owner');
  const answers = await Promise.all([setRole(asha, asha, null), setRole(ben, ben, null)]);
  expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409]);
});

test('links made by an owner end when they stop being one', async () => {
  await join(ben, 'editor');
  await setRole(asha, ben, 'owner');
  const { pageId } = await createPage(asha, teamId);
  const make = async (url: string) =>
    ((await post(ben, url, { role: 'editor' })).body as CreatedInvite).token;
  const tokens = [
    await make(`/api/teams/${teamId}/invites`),
    await make(`/api/pages/${pageId}/invites`),
  ];
  await setRole(asha, ben, null);
  for (const token of tokens) {
    expect((await post(ben, '/api/invites/accept', { token })).status).toBe(410);
  }
});

test('a team is deleted only with its name', async () => {
  const { pageId } = await createPage(asha, teamId);
  await join(ben, 'viewer');
  expect((await post(asha, `/api/teams/${teamId}/delete`, { name: 'Clinic' })).status).toBe(409);
  expect((await listFor(ben)).find(pageId)).toBeDefined();
  await post(asha, `/api/teams/${teamId}`, { name: 'Clinic' });
  expect((await listFor(ben)).team?.name).toBe('Clinic');
  expect((await post(asha, `/api/teams/${teamId}/delete`, { name: 'Clinic' })).status).toBe(200);
  expect((await listFor(ben)).find(pageId)).toBeUndefined();
  expect((await listFor(asha)).team).toBeUndefined();
});

test('a note moves to a team with what is inside it, and only its owner can move it', async () => {
  const { personal } = await listFor(asha);
  const outer = await createPage(asha, personal);
  const inner = await createPage(asha, personal, outer.pageId);
  await join(ben, 'editor');
  const move = (person: Person, workspaceId: string) =>
    post(person, `/api/pages/${outer.pageId}/workspace`, { workspaceId, sortKey: 'a5' });
  expect((await move(ben, teamId)).status).toBe(404);
  // Ben may not put things into Asha's own notes, and Asha not into Ben's.
  expect((await move(asha, (await listFor(ben)).personal)).status).toBe(409);

  expect((await move(asha, teamId)).status).toBe(200);
  const list = await listFor(ben);
  expect(list.find(outer.pageId)).toMatchObject({ workspaceId: teamId, sortKey: 'a5' });
  expect(list.find(inner.pageId)).toMatchObject({ workspaceId: teamId, parentId: outer.pageId });
  // An editor of the team doesn't own its notes.
  expect((await move(ben, list.personal)).status).toBe(403);
  expect((await move(asha, personal)).status).toBe(200);
  expect((await listFor(ben)).find(inner.pageId)).toBeUndefined();
});

test('an assigned task has a reminder only while the person is in the team', async () => {
  const { db } = database;
  const { pageId } = await createPage(asha, teamId);
  const remindAt = new Date(Date.now() + 3_600_000);
  const task = {
    id: randomUUID(),
    body: 'Call the printer',
    done: false,
    assigneeId: ben.id,
    due: { at: remindAt, onDay: null, timeZone: 'Asia/Kolkata' },
    hasDueConflict: false,
    remindAt,
  };
  const project = () => projectPage(db, pageId, () => ({ tasks: [task], imageIds: [] }));
  const reminders = () =>
    db
      .selectFrom('reminders')
      .select(['user_id', 'status'])
      .where('page_id', '=', pageId)
      .execute();
  await db.insertInto('page_changes').values({ page_id: pageId }).execute();
  await project();
  expect(await reminders()).toEqual([]);
  // Joining and leaving put the page in the queue again.
  await join(ben, 'editor');
  await project();
  expect(await reminders()).toEqual([{ user_id: ben.id, status: 'scheduled' }]);
  await setRole(asha, ben, null);
  await project();
  expect(await reminders()).toEqual([{ user_id: ben.id, status: 'cancelled' }]);
});
