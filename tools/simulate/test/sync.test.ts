import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { addTask, getTitle } from '@folio/document';
import { editPage, editTaskList, listUnsentPages, TaskIndex } from '@folio/sync-client';
import { Device } from '../src/device';
import type { Person } from '../src/server-client';
import { TestServer } from '../src/test-server';

const TOP = { parentId: null, afterId: null };
/** Real connections, storage and waiting for retries take longer than a unit test. */
vi.setConfig({ testTimeout: 20_000 });

let server: TestServer;
let asha: Person;
const devices: Device[] = [];

beforeAll(async () => {
  server = await TestServer.create();
  asha = await server.signIn('asha');
});
afterEach(() => {
  for (const device of devices.splice(0)) device.close();
});
afterAll(() => server.drop());

async function openDevice(person = asha): Promise<Device> {
  const device = await Device.create(server, person);
  devices.push(device);
  return device;
}

const createNote = (device: Device) =>
  device.list.create({ workspaceId: asha.workspaceId, position: TOP });
const titles = (device: Device) => device.list.getPages().map((page) => page.title);
const eventually = (check: () => unknown) => vi.waitFor(check, { timeout: 8_000, interval: 20 });
/** Looks at the storage, because the status needs a moment to hear about a new note. */
const hasSentAll = (device: Device) => async () => {
  expect(await device.store.db.count('commands')).toBe(0);
  expect(await listUnsentPages(device.store)).toEqual([]);
};
const isSynced = (device: Device, pageId: string) => () => {
  expect(device.sync.getStatus().connection).toBe('online');
  expect(device.sync.getPageState(pageId)).toBe('synced');
};

test('a note made on one device appears on another, and edits go both ways', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const pageId = await createNote(phone);
  const onPhone = await phone.open(pageId);
  onPhone.title.insert(0, 'Trip');
  onPhone.write('Night train');

  await eventually(() => expect(titles(laptop)).toContain('Trip'));
  const onLaptop = await laptop.open(pageId);
  await eventually(() => expect(onLaptop.read()).toContain('Night train'));
  onLaptop.write('Bicycles');
  await eventually(() => expect(onPhone.read()).toContain('Bicycles'));
  await eventually(isSynced(phone, pageId));
  await eventually(isSynced(laptop, pageId));
  expect(await listUnsentPages(laptop.store)).toEqual([]);
});

test('devices see who else has a note open, also after the server was gone', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const pageId = await createNote(phone);
  const onPhone = await phone.open(pageId);
  const onLaptop = await laptop.open(pageId);
  const seeEachOther = () => {
    expect(onPhone.others).toEqual(['Asha Rao']);
    expect(onLaptop.others).toEqual(['Asha Rao']);
  };
  await eventually(seeEachOther);

  await server.stop();
  await eventually(() => expect([...onPhone.others, ...onLaptop.others]).toEqual([]));
  await server.start();
  phone.sync.retryNow();
  laptop.sync.retryNow();
  await eventually(seeEachOther);

  await onLaptop.close();
  await eventually(() => expect(onPhone.others).toEqual([]));
});

test('both write while the server is down, and end with the same note', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const pageId = await createNote(phone);
  const onPhone = await phone.open(pageId);
  onPhone.write('Before');
  const onLaptop = await laptop.open(pageId);
  await eventually(() => expect(onLaptop.read()).toContain('Before'));
  await eventually(isSynced(phone, pageId));

  await server.stop();
  await eventually(() => expect(phone.sync.getStatus().connection).not.toBe('online'));
  onPhone.write('From the phone');
  onLaptop.write('From the laptop');
  const madeOffline = await createNote(laptop);
  await eventually(() =>
    expect(laptop.sync.getStatus().unsentPages).toEqual(new Set([pageId, madeOffline])),
  );

  await server.start();
  phone.sync.retryNow();
  laptop.sync.retryNow();
  await eventually(isSynced(phone, pageId));
  await eventually(isSynced(laptop, pageId));
  await eventually(() => expect(onPhone.read()).toBe(onLaptop.read()));
  for (const text of ['Before', 'From the phone', 'From the laptop']) {
    expect(onPhone.read()).toContain(text);
  }
  await eventually(() =>
    expect(phone.list.getPages().map((page) => page.id)).toContain(madeOffline),
  );
  await eventually(() => expect(laptop.sync.getStatus().unsentPages.size).toBe(0));
});

test('edits of a note that is closed again are still sent', async () => {
  const phone = await openDevice();
  const pageId = await createNote(phone);
  await eventually(hasSentAll(phone));
  phone.sync.setNetwork(false);
  const screen = await phone.open(pageId);
  screen.write('Written on the train');
  await screen.close();
  phone.sync.setNetwork(true);

  const laptop = await openDevice();
  const onLaptop = await laptop.open(pageId);
  await eventually(() => expect(onLaptop.read()).toContain('Written on the train'));
});

test('a change to a note that is not open is sent at once', async () => {
  const [laptop, phone] = [await openDevice(), await openDevice()];
  const pageId = await createNote(laptop);
  await eventually(hasSentAll(laptop));
  // News about the new note makes the engine look for unsent edits, which would hide a mistake.
  await new Promise((resolve) => setTimeout(resolve, 3_000));

  await editPage(laptop.store, pageId, Date.now, (doc) => getTitle(doc).insert(0, 'From Tasks'));
  await eventually(() => expect(titles(phone)).toContain('From Tasks'));
});

test('a device that was away gets notes it never opened', async () => {
  const phone = await openDevice();
  const pageId = await createNote(phone);
  await eventually(hasSentAll(phone));
  const laptop = await openDevice();
  await eventually(() => expect(laptop.sync.getStatus().lastSyncedAt).not.toBeNull());
  laptop.sync.setNetwork(false);
  const screen = await laptop.open(pageId);
  expect(screen.read()).toBeDefined();
});

test('a note deleted elsewhere goes away, and unsent edits can become a new note', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const [kept, plain] = [await createNote(phone), await createNote(phone)];
  const screen = await phone.open(kept);
  screen.title.insert(0, 'Plan');
  const onLaptop = await laptop.open(kept);
  await eventually(() => expect(onLaptop.title.toJSON()).toBe('Plan'));

  laptop.sync.setNetwork(false);
  onLaptop.write('Only on the laptop');
  await onLaptop.close();
  await phone.list.delete(kept);
  await phone.list.delete(plain);
  await eventually(hasSentAll(phone));

  laptop.sync.setNetwork(true);
  await eventually(() => expect(laptop.refused.getPages()).toHaveLength(1));
  const [refused] = laptop.refused.getPages();
  expect(refused).toMatchObject({ title: 'Plan', canStillRead: false, editedBlocks: 1 });
  await eventually(() => {
    const ids = laptop.list.getPages().map((page) => page.id);
    expect(ids).not.toContain(kept);
    expect(ids).not.toContain(plain);
  });
  const copyId = await laptop.refused.keep(refused?.id ?? '');
  expect(laptop.refused.getPages()).toEqual([]);
  const onPhone = await phone.open(copyId ?? '');
  await eventually(() => expect(onPhone.read()).toContain('Only on the laptop'));
});

test('undoing a delete brings the note back everywhere', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const pageId = await createNote(phone);
  const has = (device: Device) => device.list.getPages().some((page) => page.id === pageId);
  await eventually(() => expect(has(laptop)).toBe(true));
  await phone.list.delete(pageId);
  await eventually(() => expect(has(laptop)).toBe(false));
  await phone.list.restore(pageId);
  await eventually(() => expect(has(laptop)).toBe(true));
  expect(has(phone)).toBe(true);
});

test('when the session is over, syncing stops and nothing is lost', async () => {
  const device = await openDevice({ ...asha, cookie: '' });
  const pageId = await createNote(device);
  await eventually(() => expect(device.sync.getStatus().connection).toBe('signed-out'));
  expect(await listUnsentPages(device.store)).toEqual([pageId]);
});

test('devices that come and go while everyone writes end up equal', async () => {
  const first = await openDevice();
  const group = [first, await openDevice(), await openDevice()];
  const pageId = await createNote(first);
  const screens = await Promise.all(group.map((device) => device.open(pageId)));
  const written: string[] = [];
  for (let round = 0; round < 30; round += 1) {
    const who = round % group.length;
    if (round % 4 === 0) group[who]?.sync.setNetwork(round % 8 === 0);
    const text = `w${round}-${randomUUID()}`;
    screens[who]?.write(text);
    written.push(text);
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  for (const device of group) device.sync.setNetwork(true);
  for (const device of group) await eventually(isSynced(device, pageId));
  await eventually(() => {
    const [text, ...others] = screens.map((screen) => screen.read());
    for (const other of others) expect(other).toBe(text);
    for (const piece of written) expect(text).toContain(piece);
  });
});

test('tasks without a note, made on two offline devices, end up in one list', async () => {
  const person = await server.signIn('ben');
  const [phone, laptop] = [await openDevice(person), await openDevice(person)];
  await server.stop();
  const tools = { now: Date.now, newId: randomUUID };
  for (const [device, text] of [
    [phone, 'From the phone'],
    [laptop, 'From the laptop'],
  ] as const) {
    await editTaskList(device.store, person.workspaceId, tools, (doc) =>
      addTask(doc, { id: randomUUID(), text, assignee: person.workspaceId }),
    );
  }
  await server.start();
  for (const device of [phone, laptop]) {
    const index = await TaskIndex.open(device.store);
    await eventually(() =>
      expect(
        index
          .getTasks()
          .map(({ text }) => text)
          .toSorted(),
      ).toEqual(['From the laptop', 'From the phone']),
    );
    await eventually(hasSentAll(device));
    expect(device.list.getPages().map(({ id }) => id)).not.toContain(person.workspaceId);
  }
});
