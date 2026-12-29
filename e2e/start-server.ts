import { createTestDatabase } from '@folio/db/testing';
import { createApp } from '@folio/server/app';
import { createAuth } from '@folio/server/auth';
import { loadConfig } from '@folio/server/config';
import { randomUUID } from 'node:crypto';
import { API_PORT, APP_ORIGIN } from './ports';

/** The real server on a new, empty database that is removed when the tests end. */
const database = await createTestDatabase();
const config = loadConfig({
  APP_ORIGIN,
  DATABASE_URL: database.url,
  AUTH_SECRET: 'only-for-browser-tests-'.repeat(2),
  DEV_SIGN_IN: 'true',
});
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

// Creates the test people now. Tests that start together would race to do it.
for (const key of ['asha', 'ben']) {
  await app.inject({
    method: 'POST',
    url: '/api/development/sign-in',
    headers: { origin: APP_ORIGIN },
    payload: { key },
  });
}

await app.listen({ port: API_PORT, host: config.host });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close().then(() => database.drop()));
}
