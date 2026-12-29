import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { insertTestTeam, setTestRole } from '@folio/db/testing';
import { compactPages } from '@folio/server/worker';
import { pino } from 'pino';
import { Device } from '../src/device';
import { Relay } from '../src/relay';
import type { Person } from '../src/server-client';
import { TEST_REDIS_URL, TestServer } from '../src/test-server';

vi.setConfig({ testTimeout: 30_000 });

const ALWAYS = { updates: 1, oldAfterMinutes: 0, updatesWhenOld: 1 };

let redis: Relay;
let first: TestServer;
let second: TestServer;
let asha: Person;
let ben: Person;
let teamId: string;
const devices: Device[] = [];

beforeAll(async () => {
  redis = await Relay.to(TEST_REDIS_URL);
  first = await TestServer.create(redis.url);
  second = await TestServer.createSecond(first, redis.url);
  asha = await first.signIn('asha');
  ben = await first.signIn('ben');
  const { db } = first.database;
  const users = await db.selectFrom('user').select(['id', 'name']).execute();
  const idOf = (name: string) => users.find((user) => user.name.startsWith(name))?.id ?? '';
  teamId = await insertTestTeam(db, idOf('Asha'));
  await setTestRole(db, teamId, idOf('Ben'), 'editor');
});
afterEach(() => {
  redis.restore();
  for (const device of devices.splice(0)) device.close();
});
afterAll(async () => {
  await second.stop();
  await first.drop();
  redis.close();
});

/** Asha on the first server and Ben on the second, with the same page open. */
async function openOnBoth() {
  const [hers, his] = [await Device.create(first, asha), await Device.create(second, ben)];
  devices.push(hers, his);
  const position = { parentId: null, afterId: null };
  const pageId = await hers.list.create({ workspaceId: teamId, position });
  // Ben's device hears of the new page through the other server too.
  return { pageId, onFirst: await hers.open(pageId), onSecond: await his.open(pageId) };
}
const soon = (check: () => void) => vi.waitFor(check, { timeout: 3_000, interval: 20 });

test('people on two servers see each other and each other’s edits at once', async () => {
  const { onFirst, onSecond } = await openOnBoth();
  onFirst.write('Night train');
  await soon(() => expect(onSecond.read()).toContain('Night train'));
  onSecond.write('Bicycles');
  await soon(() => expect(onFirst.read()).toContain('Bicycles'));
  await soon(() => expect(onFirst.others).toEqual(['Ben Okafor']));
  await soon(() => expect(onSecond.others).toEqual(['Asha Rao']));
  await onSecond.close();
  await soon(() => expect(onFirst.others).toEqual([]));
});

test('edits still arrive without Redis, also when the page is compacted meanwhile', async () => {
  const { onFirst, onSecond } = await openOnBoth();
  onFirst.write('Before');
  await soon(() => expect(onSecond.read()).toContain('Before'));

  redis.cut();
  for (let line = 1; line <= 12; line += 1) onFirst.write(`Line ${line}`);
  onSecond.write('From Ben');
  await vi.waitFor(() => expect(onSecond.read()).toContain('Line 12'), { timeout: 12_000 });
  await vi.waitFor(() => expect(onFirst.read()).toContain('From Ben'), { timeout: 12_000 });
  onFirst.write('Compacted');
  await vi.waitFor(async () => {
    await compactPages(first.database.db, pino({ level: 'silent' }), ALWAYS);
    expect(onSecond.read()).toContain('Compacted');
  }, 12_000);
});

test('when Redis comes back, what was missed arrives at once', async () => {
  const { onFirst, onSecond } = await openOnBoth();
  redis.cut();
  onFirst.write('Missed');
  await new Promise((resolve) => setTimeout(resolve, 500));
  redis.restore();
  await soon(() => expect(onSecond.read()).toContain('Missed'));
  onSecond.write('And back');
  await soon(() => expect(onFirst.read()).toContain('And back'));
});
