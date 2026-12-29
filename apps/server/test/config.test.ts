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
