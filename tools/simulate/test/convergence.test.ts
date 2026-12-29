import * as fc from 'fast-check';
import { setTimeout as wait } from 'node:timers/promises';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { Device, type Screen } from '../src/device';
import { digest } from '../src/load/digest';
import { createSharedPage, readStoredPage, type SharedPage } from '../src/load/shared-page';
import { Typist } from '../src/load/typist';
import { TestServer } from '../src/test-server';

const DEVICES = 3;

interface Participant {
  device: Device;
  screen: Screen;
  typist: Typist;
}

let server: TestServer;
beforeAll(async () => {
  server = await TestServer.create();
});
afterAll(() => server.drop());

const who = fc.nat({ max: DEVICES - 1 });
const step = fc.oneof(
  { weight: 6, arbitrary: fc.tuple(fc.constant('type'), who, fc.nat({ max: 12 })) },
  { weight: 2, arbitrary: fc.tuple(fc.constant('go offline'), who) },
  { weight: 2, arbitrary: fc.tuple(fc.constant('come back'), who) },
  { weight: 1, arbitrary: fc.tuple(fc.constant('wait'), who, fc.nat({ max: 60 })) },
  { weight: 1, arbitrary: fc.tuple(fc.constant('restart the server'), who) },
);

async function join({ pageId, people }: SharedPage, index: number): Promise<Participant> {
  const person = people[index % people.length];
  if (!person) throw new Error('Nobody is there to type.');
  const device = await Device.create(server, person);
  const screen = await device.open(pageId);
  return { device, screen, typist: new Typist(screen.document.doc, Math.random) };
}

async function act({ device, typist }: Participant, action: string, amount = 0): Promise<void> {
  switch (action) {
    case 'type':
      for (let time = 0; time < amount; time += 1) typist.typeOnce();
      return;
    case 'go offline':
      device.sync.setNetwork(false);
      return;
    case 'come back':
      device.sync.setNetwork(true);
      return;
    case 'wait':
      await wait(amount);
      return;
    case 'restart the server':
      await server.stop();
      await server.start();
  }
}

// A failure prints the shortest list of steps that still fails.
test('whatever happens, all devices and the database end up equal', async () => {
  const everyoneEndsUpEqual = fc.property(fc.array(step, { maxLength: 25 }), async (steps) => {
    const page = await createSharedPage(server, server.database);
    const participants = await Promise.all(
      Array.from({ length: DEVICES }, (_, index) => join(page, index)),
    );
    try {
      for (const [action, index, amount] of steps) {
        const participant = participants[index];
        if (participant) await act(participant, action, amount);
      }
      for (const { device } of participants) device.sync.setNetwork(true);
      await vi.waitFor(
        async () => {
          const stored = digest(await readStoredPage(server.database, page.pageId));
          for (const { screen } of participants) {
            expect(digest(screen.document.doc)).toBe(stored);
          }
        },
        { timeout: 8_000, interval: 25 },
      );
    } finally {
      for (const { device, screen } of participants) {
        await screen.close();
        device.close();
      }
    }
  });
  await fc.assert(everyoneEndsUpEqual, { numRuns: 20 });
}, 90_000);
