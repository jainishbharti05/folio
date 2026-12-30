import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { listUnsentPages } from '@folio/sync-client';
import { Device } from '../src/device';
import type { Person } from '../src/server-client';
import { TestServer } from '../src/test-server';

/** Real connections, storage and waiting for retries take longer than a unit test. */
vi.setConfig({ testTimeout: 20_000 });

let server: TestServer;
let asha: Person;
let ben: Person;
const devices: Device[] = [];

beforeAll(async () => {
  server = await TestServer.create();
  [asha, ben] = [await server.signIn('asha'), await server.signIn('ben')];
});
afterEach(() => {
  for (const device of devices.splice(0)) device.close();
});
afterAll(() => server.drop());

const eventually = (check: () => unknown) => vi.waitFor(check, { timeout: 8_000, interval: 20 });

async function openDevice(person: Person): Promise<Device> {
  const device = await Device.create(server, person);
  devices.push(device);
  return device;
}

async function post(person: Person, path: string, body: unknown): Promise<unknown> {
  const response = await server.request(path, person.cookie, body);
  expect(response.status).toBe(200);
  return response.json();
}

/** Asha's note with one paragraph, which Ben has joined by a link. */
async function openSharedNote(role: 'editor' | 'viewer') {
  const [ashas, bens] = [await openDevice(asha), await openDevice(ben)];
  const position = { parentId: null, afterId: null };
  const pageId = await ashas.list.create({ workspaceId: asha.workspaceId, position });
  const note = await ashas.open(pageId);
  note.title.insert(0, 'Trip');
  note.write('Night train');
  await eventually(() => expect(ashas.sync.getPageState(pageId)).toBe('synced'));
  const { token } = (await post(asha, `/api/pages/${pageId}/invites`, { role })) as {
    token: string;
  };
  await post(ben, '/api/invites/accept', { token });
  const listed = () => bens.list.getPages().find(({ id }) => id === pageId);
  await eventually(() => expect(listed()?.role).toBe(role));
  return { pageId, ashas, bens, note, listed };
}

async function setRoleOfBen(pageId: string, role: 'viewer' | null): Promise<void> {
  const { people } = (await (
    await server.request(`/api/pages/${pageId}/sharing`, asha.cookie)
  ).json()) as { people: { id: string; role: string }[] };
  const id = people.find((person) => person.role !== 'owner')?.id;
  await post(asha, `/api/pages/${pageId}/people/${id}`, { role });
}

test('an editor made a viewer while offline and typing is offered their own copy', async () => {
  const { pageId, bens, note, listed } = await openSharedNote('editor');
  const screen = await bens.open(pageId);
  bens.sync.setNetwork(false);
  screen.write('A sentence from the train');
  await eventually(async () => expect(await listUnsentPages(bens.store)).toEqual([pageId]));
  await setRoleOfBen(pageId, 'viewer');
  bens.sync.setNetwork(true);

  await eventually(() => expect(bens.refused.getPages()).toHaveLength(1));
  const [refused] = bens.refused.getPages();
  expect(refused).toMatchObject({ title: 'Trip', canStillRead: true, editedBlocks: 1 });
  expect(listed()?.role).toBe('viewer');
  // What was typed is not in the note any more, for either of them.
  await screen.close();
  const again = await bens.open(pageId);
  await eventually(() => expect(again.read()).toContain('Night train'));
  expect(again.read()).not.toContain('A sentence');
  expect(note.read()).not.toContain('A sentence');

  const copyId = (await bens.refused.keep(refused?.id ?? '')) ?? '';
  const copy = await bens.open(copyId);
  expect(copy.read()).toContain('Night train');
  expect(copy.read()).toContain('A sentence from the train');
  await eventually(() => expect(bens.sync.getPageState(copyId)).toBe('synced'));
  expect(bens.list.getPages().find(({ id }) => id === copyId)).toMatchObject({
    role: 'owner',
    workspaceId: ben.workspaceId,
  });
});

test('a note is gone from the device of someone who is removed from it', async () => {
  const { pageId, bens, listed } = await openSharedNote('editor');
  const screen = await bens.open(pageId);
  await setRoleOfBen(pageId, null);
  await eventually(() => expect(listed()).toBeUndefined());
  await eventually(async () =>
    expect(await bens.store.db.countFromIndex('updates', 'byPage', pageId)).toBe(0),
  );
  // Nothing was only here, so there is nothing to ask.
  expect(bens.refused.getPages()).toEqual([]);
  // The note is still on the screen. Typing there must not bring it back to the disk.
  screen.write('Too late');
  await screen.close();
  expect(await bens.store.db.countFromIndex('updates', 'byPage', pageId)).toBe(0);
});

test('discarding refused edits leaves only the shared note', async () => {
  const { pageId, bens } = await openSharedNote('viewer');
  const screen = await bens.open(pageId);
  screen.write(`Not allowed ${randomUUID()}`);
  await eventually(() => expect(bens.refused.getPages()).toHaveLength(1));
  await bens.refused.discard(bens.refused.getPages()[0]?.id ?? '');
  expect(bens.refused.getPages()).toEqual([]);
  expect(bens.list.getPages().map(({ id }) => id)).toContain(pageId);
  expect(await listUnsentPages(bens.store)).toEqual([]);
});
