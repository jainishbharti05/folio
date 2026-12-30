import {
  createTestDatabase,
  insertTestTeam,
  setTestRole,
  type TestDatabase,
} from '@folio/db/testing';
import { SCHEMA_VERSION } from '@folio/document';
import { pageListSchema, type PageChange } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import { refusedWith, TestClient } from './sync-client';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

let database: TestDatabase;
let app: FastifyInstance;
let port: number;
let asha: Person;
let ben: Person;
let team: string;
let pageId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database);
  await app.listen({ host: '127.0.0.1', port: 0 });
  port = (app.server.address() as AddressInfo).port;
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
  team = await insertTestTeam(database.db, asha.id);
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  await setTestRole(database.db, team, ben.id, 'editor');
  pageId = await createPage();
});

async function command(person: Person, change: unknown, id: string = randomUUID()) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/page-commands',
    headers: { origin: ORIGIN, cookie: person.cookie },
    payload: { id, change },
  });
  return { status: response.statusCode, body: response.json<unknown>() };
}

async function createPage(): Promise<string> {
  const id = randomUUID();
  const change: PageChange = {
    type: 'create',
    pageId: id,
    workspaceId: team,
    parentId: null,
    sortKey: 'a0',
    kind: 'text',
    schemaVersion: 1,
  };
  expect(await command(asha, change)).toEqual({ status: 200, body: { applied: true } });
  return id;
}

async function pagesOf(person: Person) {
  const response = await app.inject({ url: '/api/pages', headers: { cookie: person.cookie } });
  return pageListSchema.parse(response.json()).pages;
}

const socketOf = (person: Person) => ({ port, origin: ORIGIN, cookie: person.cookie });

function write(doc: Y.Doc, text: string) {
  const before = Y.encodeStateVector(doc);
  doc.getText('t').insert(doc.getText('t').length, text);
  return Y.encodeStateAsUpdate(doc, before);
}

function read(...updates: Uint8Array[]): string {
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc.getText('t').toJSON();
}

describe('opening a socket', () => {
  test('needs the app and a session', async () => {
    expect(await refusedWith({ port, origin: ORIGIN })).toBe(401);
    expect(await refusedWith({ ...socketOf(asha), origin: 'https://evil.example' })).toBe(403);
  });

  test('an app that speaks an older protocol is told to update', async () => {
    const client = await TestClient.connect(socketOf(asha));
    client.send({ type: 'hello', protocolVersion: 0, schemaVersion: 1 });
    expect(await client.next('update-required')).toMatchObject({ pageId: null });
    expect(await client.closed).toBe(1008);
  });

  test('nothing works before hello, and bytes that make no sense end it', async () => {
    const silent = await TestClient.connect(socketOf(asha));
    silent.send({ type: 'open', pageId, mode: 'live', stateVector: new Uint8Array() });
    expect(await silent.closed).toBe(1003);
    const broken = await TestClient.start(socketOf(asha));
    broken.sendBytes(Uint8Array.from([250, 1, 2]));
    expect(await broken.closed).toBe(1003);
  });
});

describe('editing', () => {
  test('an edit reaches the others and is there after everyone left', async () => {
    const [a, b] = await Promise.all([
      TestClient.start(socketOf(asha)),
      TestClient.start(socketOf(ben)),
    ]);
    await a.open(pageId);
    expect(await b.open(pageId)).toMatchObject({ role: 'editor' });

    a.send({ type: 'update', pageId, seq: 7, update: write(new Y.Doc(), 'hello') });
    expect(await a.next('ack')).toEqual({ type: 'ack', pageId, seq: 7 });
    expect(read((await b.next('update')).update)).toBe('hello');

    const rows = await database.db
      .selectFrom('page_updates')
      .select(['author_id'])
      .where('page_id', '=', pageId)
      .execute();
    expect(rows).toEqual([{ author_id: asha.id }]);
    a.close();
    b.close();
  });

  test('a device that comes back gets only what it is missing, and sends the rest', async () => {
    const a = await TestClient.start(socketOf(asha));
    await a.open(pageId);
    const shared = new Y.Doc();
    const first = write(shared, 'one ');
    a.send({ type: 'update', pageId, seq: 1, update: first });
    await a.next('ack');

    // Ben has the first edit, writes offline, and misses the second.
    const offline = new Y.Doc();
    Y.applyUpdate(offline, first);
    offline.getText('t').insert(0, 'ben ');
    a.send({ type: 'update', pageId, seq: 2, update: write(shared, 'two') });
    await a.next('ack');

    const b = await TestClient.start(socketOf(ben));
    const state = await b.open(pageId, Y.encodeStateVector(offline));
    expect(read(state.update)).toBe('');
    Y.applyUpdate(offline, state.update);
    const missing = Y.encodeStateAsUpdate(offline, state.stateVector);
    b.send({ type: 'update', pageId, seq: 1, update: missing });
    Y.applyUpdate(shared, (await a.next('update')).update);

    expect(shared.getText('t').toJSON()).toBe('ben one two');
    expect(offline.getText('t').toJSON()).toBe('ben one two');
    // Sending it twice, as after a lost ack, changes nothing.
    b.send({ type: 'update', pageId, seq: 2, update: missing });
    await b.next('ack');
    b.send({ type: 'open', pageId, mode: 'once', stateVector: new Uint8Array() });
    expect(read((await b.next('state')).update)).toBe('ben one two');
    a.close();
    b.close();
  });

  test('the list shows the title a moment after it was typed', async () => {
    const a = await TestClient.start(socketOf(asha));
    const b = await TestClient.start(socketOf(ben));
    await a.open(pageId);
    const doc = new Y.Doc();
    doc.getText('title').insert(0, 'Trip');
    a.send({ type: 'update', pageId, seq: 1, update: Y.encodeStateAsUpdate(doc) });
    await b.next('list-changed');
    // The first news can be about a page from another test.
    await expect
      .poll(async () => (await pagesOf(ben)).find(({ id }) => id === pageId))
      .toMatchObject({ title: 'Trip', role: 'editor' });
    a.close();
    b.close();
  });
});

describe('roles', () => {
  test('a viewer reads, and every edit they send is refused', async () => {
    await setTestRole(database.db, team, ben.id, 'viewer');
    const b = await TestClient.start(socketOf(ben));
    expect(await b.open(pageId)).toMatchObject({ role: 'viewer' });
    b.send({ type: 'update', pageId, seq: 1, update: write(new Y.Doc(), 'mine') });
    expect(await b.next('reject')).toEqual({ type: 'reject', pageId, seq: 1, reason: 'role' });
    const rows = await database.db
      .selectFrom('page_updates')
      .selectAll()
      .where('page_id', '=', pageId)
      .execute();
    expect(rows).toEqual([]);
    b.close();
  });

  test('someone without access gets nothing, whether or not the page exists', async () => {
    await setTestRole(database.db, team, ben.id, null);
    const b = await TestClient.start(socketOf(ben));
    for (const mode of ['live', 'once'] as const) {
      for (const id of [pageId, randomUUID()]) {
        b.send({ type: 'open', pageId: id, mode, stateVector: new Uint8Array() });
        expect(await b.next('role')).toEqual({ type: 'role', pageId: id, role: null });
      }
    }
    b.send({ type: 'update', pageId, seq: 1, update: write(new Y.Doc(), 'mine') });
    expect(await b.next('reject')).toMatchObject({ reason: 'role' });
    b.close();
  });

  test('deleting a page closes it for everyone who has it open', async () => {
    const b = await TestClient.start(socketOf(ben));
    await b.open(pageId);
    await command(asha, { type: 'delete', pageId });
    expect(await b.next('role')).toEqual({ type: 'role', pageId, role: null });
    b.send({ type: 'update', pageId, seq: 1, update: write(new Y.Doc(), 'late') });
    expect(await b.next('reject')).toMatchObject({ reason: 'role' });
    b.close();
  });
});

test('a page that needs a newer app does not open in an older one', async () => {
  const a = await TestClient.start(socketOf(asha));
  await a.open(pageId);
  a.send({ type: 'update', pageId, seq: 1, update: write(new Y.Doc(), 'new') });
  await a.next('ack');
  const old = await TestClient.start(socketOf(ben), SCHEMA_VERSION - 1);
  for (const mode of ['live', 'once'] as const) {
    old.send({ type: 'open', pageId, mode, stateVector: new Uint8Array() });
    expect(await old.next('update-required')).toMatchObject({ pageId });
  }
  a.close();
  old.close();
});

describe('page commands', () => {
  test('a repeated command is applied once', async () => {
    const id = randomUUID();
    const change = { type: 'move', pageId, parentId: null, sortKey: 'a5' };
    const applied = { status: 200, body: { applied: true } };
    expect(await command(asha, change, id)).toEqual(applied);
    await command(asha, { ...change, sortKey: 'a9' });
    expect(await command(asha, change, id)).toEqual(applied);
    expect((await pagesOf(asha)).find((page) => page.id === pageId)?.sortKey).toBe('a9');
  });

  test('nonsense is a 400, and no access is a final no', async () => {
    expect((await command(asha, { type: 'explode', pageId })).status).toBe(400);
    await setTestRole(database.db, team, ben.id, 'viewer');
    expect(await command(ben, { type: 'delete', pageId })).toEqual({
      status: 200,
      body: { applied: false, reason: 'no-access' },
    });
  });
});

test('a host that limits connections gets them back in time, with every edit stored', async () => {
  const ends: Promise<void>[] = [];
  const limited = createTestApp(
    database,
    {},
    { longestConnectionMs: 400, onConnection: (closed) => void ends.push(closed) },
  );
  await limited.listen({ host: '127.0.0.1', port: 0 });
  const address = limited.server.address() as AddressInfo;
  const client = await TestClient.start({ ...socketOf(asha), port: address.port });
  await client.open(pageId);
  client.send({ type: 'update', pageId, seq: 1, update: write(new Y.Doc(), 'last words') });
  client.close();
  await Promise.all(ends);
  const { rows } = await database.pool.query('SELECT 1 FROM page_updates WHERE page_id = $1', [
    pageId,
  ]);
  expect(rows).toHaveLength(1);

  const idle = await TestClient.start({ ...socketOf(asha), port: address.port });
  expect(await idle.closed).toBe(1001);
  await limited.close();
});
