import type { TestDatabase } from '@folio/db/testing';
import type { FastifyInstance } from 'fastify';
import { createApp } from '../src/app';
import type { Config } from '../src/config';
import type { Hosting } from '../src/hosting';

export const ORIGIN = 'http://localhost:8080';

export interface Person {
  id: string;
  cookie: string;
}

/** The app with only what every test needs. `change` adds the rest. */
export function createTestApp(
  database: TestDatabase,
  change: Partial<Config> = {},
  hosting: Hosting = {},
) {
  const config: Config = {
    host: '127.0.0.1',
    port: 0,
    trustProxy: false,
    appOrigin: ORIGIN,
    databaseUrl: database.url,
    redisUrl: null,
    objectStore: null,
    blobToken: null,
    authSecret: 'test-secret-'.repeat(4),
    google: null,
    github: null,
    developmentSignIn: true,
    developmentPassword: null,
    push: null,
    ...change,
  };
  return createApp(config, {}, hosting);
}

export async function signIn(app: FastifyInstance, key: 'asha' | 'ben'): Promise<Person> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/development/sign-in',
    headers: { origin: ORIGIN },
    payload: { key },
  });
  const cookie = response.cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
  const account = await app.inject({ url: '/api/account', headers: { cookie } });
  return { id: account.json<{ user: { id: string } }>().user.id, cookie };
}
