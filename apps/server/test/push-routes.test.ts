import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { pushSettingsSchema } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { generateVAPIDKeys } from 'web-push';
import { createApp } from '../src/app';
import { deviceKeys, FakePushService } from './fake-push-service';

const ORIGIN = 'http://localhost:8080';
const keys = generateVAPIDKeys();
const service = new FakePushService();

let database: TestDatabase;
let app: FastifyInstance;
let asha: string;
let ben: string;

beforeAll(async () => {
  database = await createTestDatabase();
  await service.start();
  app = createApp({
    host: '127.0.0.1',
    port: 0,
    appOrigin: ORIGIN,
    databaseUrl: database.url,
    redisUrl: null,
    authSecret: 'test-secret-'.repeat(4),
    google: null,
    github: null,
    developmentSignIn: true,
    developmentPassword: null,
    push: { ...keys, subject: 'mailto:test@example.com', extraOrigin: service.origin },
  });
  asha = await signIn('asha');
  ben = await signIn('ben');
});
afterAll(async () => {
  await app.close();
  service.stop();
  await database.drop();
});

async function signIn(key: string): Promise<string> {
  const { cookies } = await post('/api/development/sign-in', '', { key });
  return cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
}

function post(url: string, cookie: string, payload: object = {}) {
  return app.inject({ method: 'POST', url, headers: { origin: ORIGIN, cookie }, payload });
}

async function settings(cookie: string) {
  const response = await app.inject({ url: '/api/push', headers: { cookie } });
  return pushSettingsSchema.parse(response.json());
}

function newDevice() {
  return {
    endpoint: `${service.origin}/${randomUUID()}`,
    ...deviceKeys(),
    label: 'Chrome on Mac',
  };
}

async function register(cookie: string, device = newDevice()): Promise<string> {
  return (await post('/api/push/devices', cookie, device)).json<{ id: string }>().id;
}

test('a device is listed for its own person only', async () => {
  const id = await register(asha);
  const mine = await settings(asha);
  expect(mine.publicKey).toBe(keys.publicKey);
  expect(mine.devices).toEqual([{ id, label: 'Chrome on Mac', lastSuccessAt: null }]);
  expect((await settings(ben)).devices).toEqual([]);

  await post(`/api/push/devices/${id}/remove`, ben);
  expect((await post(`/api/push/devices/${id}/test`, ben)).statusCode).toBe(404);
  expect((await settings(asha)).devices).toHaveLength(1);
  await post(`/api/push/devices/${id}/remove`, asha);
  expect((await settings(asha)).devices).toEqual([]);
});

test('a browser where someone else signs in reminds only them', async () => {
  const device = newDevice();
  const id = await register(asha, device);
  expect(await register(ben, device)).toBe(id);
  expect((await settings(asha)).devices).toEqual([]);
  expect((await settings(ben)).devices).toHaveLength(1);
  await post(`/api/push/devices/${id}/remove`, ben);
});

test('an address that is no push service is refused', async () => {
  const device = { ...newDevice(), endpoint: 'https://internal.example/admin' };
  expect((await post('/api/push/devices', asha, device)).statusCode).toBe(400);
});

test('a test message says whether it got through, and forgets a device that is gone', async () => {
  const id = await register(asha);
  const send = async () => (await post(`/api/push/devices/${id}/test`, asha)).json<object>();
  expect(await send()).toEqual({ result: 'sent' });
  service.answer = { status: 500 };
  expect(await send()).toEqual({ result: 'failed' });
  service.answer = { status: 410 };
  expect(await send()).toEqual({ result: 'gone' });
  expect((await settings(asha)).devices).toEqual([]);
});

test('devices need a signed-in person', async () => {
  expect((await app.inject('/api/push')).statusCode).toBe(401);
  expect((await post('/api/push/devices', '', newDevice())).statusCode).toBe(401);
});
