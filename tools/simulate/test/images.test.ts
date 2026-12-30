import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { listUnsentPages } from '@folio/sync-client';
import { Device } from '../src/device';
import type { Person } from '../src/server-client';
import { TestServer } from '../src/test-server';

const TOP = { parentId: null, afterId: null };
/** The smallest PNG there is: one pixel. */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const png = { data: new Uint8Array(PIXEL).buffer, type: 'image/png' };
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

async function openDevice(): Promise<Device> {
  const device = await Device.create(server, asha);
  devices.push(device);
  return device;
}

const createNote = (device: Device) =>
  device.list.create({ workspaceId: asha.workspaceId, position: TOP });
const eventually = (check: () => unknown) => vi.waitFor(check, { timeout: 8_000, interval: 20 });
const isOnline = (device: Device) => () =>
  expect(device.sync.getStatus().connection).toBe('online');

test('an image added without a connection arrives on the other device later', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  await eventually(isOnline(laptop));
  await server.stop();
  const pageId = await createNote(phone);
  const onPhone = await phone.open(pageId);
  const key = { pageId, id: randomUUID() };
  await phone.images.add(key, png);
  expect(await phone.images.open(key)).toMatchObject({ type: 'image/png' });
  expect(await laptop.images.open(key)).toBe('unreachable');
  await eventually(() => expect(phone.sync.getStatus().unsentImages).toEqual([key]));

  await server.start();
  phone.sync.retryNow();
  laptop.sync.retryNow();
  await eventually(() => expect(phone.sync.getPageState(pageId)).toBe('synced'));
  expect(phone.sync.getStatus()).toMatchObject({ unsentImages: [], unsentPages: new Set() });
  expect(await laptop.images.open(key)).toMatchObject({ type: 'image/webp' });
  // The first device now has what everyone else gets.
  expect(await phone.images.open(key)).toMatchObject({ type: 'image/webp' });
  await onPhone.close();
});

test('whoever waits for an image hears when it is there', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const pageId = await createNote(phone);
  await eventually(() => expect(laptop.list.getPages().map(({ id }) => id)).toContain(pageId));
  const key = { pageId, id: randomUUID() };
  expect(await laptop.images.open(key)).toBe('waiting');
  const heard = vi.fn();
  laptop.store.subscribe(({ type }) => {
    if (type === 'images-arrived') heard();
  });
  await phone.images.add(key, png);
  await eventually(async () => {
    expect(heard).toHaveBeenCalled();
    expect(await laptop.images.open(key)).toMatchObject({ type: 'image/webp' });
  });
});

test('a file that the server refuses stays here, and the note says so', async () => {
  const phone = await openDevice();
  const pageId = await createNote(phone);
  const broken = { pageId, id: randomUUID() };
  await phone.images.add(broken, { data: new ArrayBuffer(9), type: 'image/png' });
  const good = { pageId, id: randomUUID() };
  await phone.images.add(good, png);
  await eventually(() => expect(phone.sync.getStatus().unsentImages).toEqual([broken]));
  await eventually(() => expect(phone.sync.getPageState(pageId)).toBe('refused'));
  expect(phone.sync.getStatus().connection).toBe('online');
});

test('a copy in another note has a file of its own', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const [from, to] = [await createNote(phone), await createNote(phone)];
  const id = randomUUID();
  await phone.images.add({ pageId: from, id }, png);
  await phone.images.copy({ pageId: from, id }, to);
  await eventually(() => expect(phone.sync.getStatus().unsentImages).toEqual([]));
  expect(await laptop.images.open({ pageId: to, id })).toMatchObject({ type: 'image/webp' });
});

test('a note deleted elsewhere is kept with the image that never left this device', async () => {
  const [phone, laptop] = [await openDevice(), await openDevice()];
  const pageId = await createNote(phone);
  await eventually(() => expect(laptop.list.getPages().map(({ id }) => id)).toContain(pageId));
  // The text of the note is on the server. Only the image is not.
  await eventually(async () => expect(await listUnsentPages(phone.store)).toEqual([]));
  const before = new Set(phone.list.getPages().map((page) => page.id));
  phone.sync.setNetwork(false);
  const id = randomUUID();
  await phone.images.add({ pageId, id }, png);
  await laptop.list.delete(pageId);
  await eventually(async () => expect(await laptop.store.db.count('commands')).toBe(0));

  phone.sync.setNetwork(true);
  await eventually(() => expect(phone.copies).toHaveLength(1));
  const kept = phone.list.getPages().find((page) => !before.has(page.id))?.id ?? '';
  await eventually(() => expect(phone.sync.getStatus().unsentImages).toEqual([]));
  expect(await laptop.images.open({ pageId: kept, id })).toMatchObject({ type: 'image/webp' });
});
