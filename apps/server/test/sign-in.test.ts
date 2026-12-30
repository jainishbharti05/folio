import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { accountSchema } from '@folio/protocol';
import { getMigrations } from 'better-auth/db/migration';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { enforceRouteAccess } from '../src/api/access';
import { createApp } from '../src/app';
import { createAuth } from '../src/auth';
import type { Config } from '../src/config';

const ORIGIN = 'http://localhost:8080';

let database: TestDatabase;
let config: Config;
let app: FastifyInstance;

beforeAll(async () => {
  database = await createTestDatabase();
  config = {
    host: '127.0.0.1',
    port: 0,
    trustProxy: false,
    appOrigin: ORIGIN,
    databaseUrl: database.url,
    redisUrl: null,
    objectStore: null,
    blobToken: null,
    authSecret: 'test-secret-'.repeat(4),
    google: { clientId: 'google-id', clientSecret: 'google-secret' },
    github: null,
    developmentSignIn: true,
    developmentPassword: null,
    push: null,
  };
  app = createApp(config);
  await app.ready();
});
afterAll(async () => {
  await app.close();
  await database.drop();
});

function signIn(key: string): Promise<LightMyRequestResponse> {
  return app.inject({
    method: 'POST',
    url: '/api/development/sign-in',
    headers: { origin: ORIGIN },
    payload: { key },
  });
}

function cookieHeader(response: LightMyRequestResponse): string {
  return response.cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
}

function getAccount(cookie?: string): Promise<LightMyRequestResponse> {
  return app.inject({ url: '/api/account', headers: cookie ? { cookie } : {} });
}

describe('development sign-in', () => {
  test('gives an account with one personal workspace, the same one every time', async () => {
    const first = accountSchema.parse(
      (await getAccount(cookieHeader(await signIn('asha')))).json(),
    );
    const second = accountSchema.parse(
      (await getAccount(cookieHeader(await signIn('asha')))).json(),
    );
    expect(first.user.name).toBe('Asha Rao');
    expect(first.workspaces).toMatchObject([{ kind: 'personal', role: 'owner' }]);
    expect(second).toEqual(first);
  });

  test('refuses a person it does not know', async () => {
    expect((await signIn('mallory')).statusCode).toBe(400);
  });

  test('asks for the password if there is one', async () => {
    const reachable = createApp({ ...config, developmentPassword: 'correct horse' });
    const attempt = async (password?: string) => {
      const response = await reachable.inject({
        method: 'POST',
        url: '/api/development/sign-in',
        headers: { origin: ORIGIN },
        payload: { key: 'asha', password },
      });
      return [response.statusCode, response.cookies.length > 0];
    };
    expect(await attempt()).toEqual([403, false]);
    expect(await attempt('wrong')).toEqual([403, false]);
    expect(await attempt('correct horse')).toEqual([200, true]);
    await reachable.close();
  });

  test('is absent when it is turned off', async () => {
    const strict = createApp({ ...config, developmentSignIn: false });
    const [route, options, password] = await Promise.all([
      strict.inject({
        method: 'POST',
        url: '/api/development/sign-in',
        headers: { origin: ORIGIN },
        payload: { key: 'asha' },
      }),
      strict.inject('/api/sign-in-options'),
      strict.inject({
        method: 'POST',
        url: '/api/auth/sign-up/email',
        headers: { origin: ORIGIN },
        payload: { name: 'M', email: 'm@example.com', password: 'long-enough-password' },
      }),
    ]);
    await strict.close();
    expect(route.statusCode).toBe(404);
    expect(options.json()).toEqual({
      providers: ['google'],
      developmentUsers: [],
      developmentPassword: false,
    });
    expect(password.statusCode).toBe(400);
  });
});

describe('sessions', () => {
  test('the cookie cannot be read by scripts', async () => {
    const cookies = (await signIn('ben')).cookies;
    expect(cookies.length).toBeGreaterThan(0);
    for (const cookie of cookies) {
      expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
    }
  });

  test('no cookie or a made-up one is refused', async () => {
    expect((await getAccount()).statusCode).toBe(401);
    expect((await getAccount('better-auth.session_token=made.up')).statusCode).toBe(401);
  });

  test('signing out ends the session on the server', async () => {
    const cookie = cookieHeader(await signIn('ben'));
    const signOut = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { origin: ORIGIN, cookie },
    });
    expect(signOut.statusCode).toBe(200);
    expect((await getAccount(cookie)).statusCode).toBe(401);
  });

  test('a request from another site cannot sign someone out', async () => {
    const cookie = cookieHeader(await signIn('ben'));
    const response = await app.inject({
      method: 'POST',
      url: '/api/auth/sign-out',
      headers: { origin: 'https://evil.example', cookie },
    });
    expect(response.statusCode).toBe(403);
    expect((await getAccount(cookie)).statusCode).toBe(200);
  });
});

test('Google sign-in sends the browser to Google and back to this app', async () => {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/social',
    headers: { origin: ORIGIN },
    payload: { provider: 'google', callbackURL: '/' },
  });
  const target = new URL(response.json<{ url: string }>().url);
  expect(target.hostname).toBe('accounts.google.com');
  expect(target.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/google`);
});

test('a route that does not say who may call it stops the server from starting', async () => {
  const { default: Fastify } = await import('fastify');
  const bare = Fastify();
  enforceRouteAccess(bare, createAuth(config, database.pool));
  expect(() => bare.get('/api/forgotten', () => 'secret')).toThrow('does not declare its access');
});

test('our migrations match the tables Better Auth expects', async () => {
  const { toBeCreated, toBeAdded } = await getMigrations(createAuth(config, database.pool).options);
  expect({ toBeCreated, toBeAdded }).toEqual({ toBeCreated: [], toBeAdded: [] });
});
