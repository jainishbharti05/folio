import { setPageRole } from '@folio/db';
import { createTestDatabase } from '@folio/db/testing';
import { createApp } from '@folio/server/app';
import { createAuth } from '@folio/server/auth';
import { loadConfig } from '@folio/server/config';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { generateVAPIDKeys } from 'web-push';
import { API_PORT, APP_ORIGIN, PUSH_ORIGIN, PUSH_PORT } from './ports';
import { createPushService } from './push-service';

/** The real server on a new, empty database that is removed when the tests end. */
const database = await createTestDatabase();
const keys = generateVAPIDKeys();
const environment = {
  APP_ORIGIN,
  DATABASE_URL: database.url,
  AUTH_SECRET: 'only-for-browser-tests-'.repeat(2),
  DEV_SIGN_IN: 'true',
  VAPID_PUBLIC_KEY: keys.publicKey,
  VAPID_PRIVATE_KEY: keys.privateKey,
  VAPID_SUBJECT: 'mailto:test@example.com',
  DEV_PUSH_SERVICE: PUSH_ORIGIN,
  S3_ENDPOINT: 'http://localhost:8333',
  S3_BUCKET: 'folio',
  S3_ACCESS_KEY: 'folio',
  S3_SECRET_KEY: 'folio-local-only',
};
const config = loadConfig(environment);
const app = createApp(config);
/** Tests run side by side, so each gets a person of its own instead of sharing Asha's notes. */
const testAuth = createAuth(config, database.pool);
app.post<{ Body: { name: string } }>(
  '/api/test/sign-in',
  { config: { access: 'public' } },
  async (request, reply) => {
    const response = await testAuth.api.signUpEmail({
      body: {
        name: request.body.name,
        email: `${randomUUID()}@example.com`,
        password: randomUUID(),
      },
      asResponse: true,
    });
    return reply.header('set-cookie', response.headers.getSetCookie()).send({});
  },
);
/** Sharing has no screen yet. */
app.post<{ Body: { pageId: string; userId: string } }>(
  '/api/test/share',
  { config: { access: 'public' } },
  async ({ body }) => {
    await setPageRole(database.db, body.pageId, body.userId, 'editor');
    return {};
  },
);

// Creates the test people now. Tests that start together would race to do it.
for (const key of ['asha', 'ben']) {
  await app.inject({
    method: 'POST',
    url: '/api/development/sign-in',
    headers: { origin: APP_ORIGIN },
    payload: { key },
  });
}

const pushService = createPushService().listen(PUSH_PORT, '127.0.0.1');
/** Two, because sending every reminder once has to hold with several. */
const workers = [1, 2].map(() =>
  spawn(process.execPath, ['--import', 'tsx', '../apps/server/src/worker.ts'], {
    env: { ...process.env, ...environment },
    stdio: ['ignore', 'ignore', 'inherit'],
  }),
);

await app.listen({ port: API_PORT, host: config.host });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    pushService.close();
    const stopped = workers.map((worker) => {
      const exited = once(worker, 'exit');
      worker.kill('SIGTERM');
      return exited;
    });
    void Promise.all([...stopped, app.close()]).then(() => database.drop());
  });
}
