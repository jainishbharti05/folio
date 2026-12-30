import { expect, test } from 'vitest';
import { loadConfig } from '../src/config';

const valid = {
  APP_ORIGIN: 'http://localhost:8080',
  DATABASE_URL: 'postgres://localhost/folio',
  AUTH_SECRET: 'a'.repeat(32),
};

test('names every setting that is missing', () => {
  expect(() => loadConfig({})).toThrow(/APP_ORIGIN[\s\S]*DATABASE_URL[\s\S]*AUTH_SECRET/);
});

test('refuses development sign-in in production', () => {
  const environment = { ...valid, NODE_ENV: 'production', DEV_SIGN_IN: 'true' };
  expect(() => loadConfig(environment)).toThrow('DEV_SIGN_IN');
});

test('offers the test people only where development sign-in is turned on', () => {
  expect(loadConfig({ ...valid, NODE_ENV: 'production' }).developmentSignIn).toBe(false);
  expect(loadConfig({ ...valid, DEV_SIGN_IN: 'true' }).developmentSignIn).toBe(true);
});

test('turns a provider on only when both its values are set', () => {
  const config = loadConfig({
    ...valid,
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: '',
    GITHUB_CLIENT_ID: 'id',
    GITHUB_CLIENT_SECRET: 'secret',
  });
  expect(config.google).toBeNull();
  expect(config.github).toEqual({ clientId: 'id', clientSecret: 'secret' });
});

test('believes a proxy about who the visitor is only when told to', () => {
  expect(loadConfig(valid).trustProxy).toBe(false);
  expect(loadConfig({ ...valid, TRUST_PROXY: 'true' }).trustProxy).toBe(true);
});

test('refuses a stand-in push service in production', () => {
  const environment = { ...valid, NODE_ENV: 'production', DEV_PUSH_SERVICE: 'http://localhost:1' };
  expect(() => loadConfig(environment)).toThrow('DEV_PUSH_SERVICE');
});

test('reminders need all three push settings', () => {
  expect(loadConfig(valid).push).toBeNull();
  expect(() => loadConfig({ ...valid, VAPID_PRIVATE_KEY: 'x' })).toThrow('VAPID_SUBJECT');
});

test('development sign-in needs a password once other devices can reach it', () => {
  const tunnel = {
    ...valid,
    APP_ORIGIN: 'https://some-words.trycloudflare.com',
    DEV_SIGN_IN: 'true',
  };
  expect(() => loadConfig(tunnel)).toThrow('DEV_SIGN_IN_PASSWORD');
  expect(() => loadConfig({ ...tunnel, DEV_SIGN_IN_PASSWORD: 'short' })).toThrow('12 characters');
  const config = loadConfig({ ...tunnel, DEV_SIGN_IN_PASSWORD: 'long enough password' });
  expect(config.developmentPassword).toBe('long enough password');
});
