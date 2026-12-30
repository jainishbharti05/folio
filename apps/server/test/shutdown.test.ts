import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { Agent, get } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createTestApp } from './test-app';

let database: TestDatabase;
beforeAll(async () => {
  database = await createTestDatabase();
});
afterAll(() => database.drop());

test('stops at once after the last answer, also if the visitor keeps the connection', async () => {
  const app = createTestApp(database);
  let answer = (): void => undefined;
  const started = new Promise<void>((resolve) => {
    app.get('/api/slow', { config: { access: 'public' } }, async () => {
      resolve();
      await new Promise<void>((done) => (answer = done));
      return { ok: true };
    });
  });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const { port } = app.server.address() as AddressInfo;
  // Like Caddy, which uses a connection again for the next request.
  const agent = new Agent({ keepAlive: true });
  const status = new Promise<number | undefined>((resolve, reject) => {
    get({ port, path: '/api/slow', agent }, (response) => {
      response.resume().on('end', () => resolve(response.statusCode));
    }).on('error', reject);
  });
  await started;

  const closed = app.close();
  // From here on, only the answer itself can end the connection.
  await expect.poll(() => app.server.listening).toBe(false);
  answer();
  expect(await status).toBe(200);
  await closed;
  agent.destroy();
}, 5_000);
