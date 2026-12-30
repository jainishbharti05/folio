import { addPerson } from '@folio/db';
import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import type { Account, SignInProvider } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { answerAsProvider, codeFor, type ProviderPerson } from '../src/testing/stand-in-providers';
import { createTestApp, ORIGIN, signIn } from './test-app';

let database: TestDatabase;
let app: FastifyInstance;

beforeAll(async () => {
  database = await createTestDatabase();
  const credentials = { clientId: 'folio', clientSecret: 'secret' };
  app = createTestApp(database, { google: credentials, github: credentials });
  await app.ready();
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(() => {
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    const answer = await answerAsProvider(request);
    if (!answer) throw new Error(`Nothing stands in for ${request.url}`);
    return answer;
  });
});
afterEach(() => vi.unstubAllGlobals());

let lastId = 1000;
function newPerson(change: Partial<ProviderPerson> = {}): ProviderPerson {
  lastId += 1;
  const email = `${randomUUID()}@people.example`;
  return { id: lastId, name: 'Meera Nair', email, isVerified: true, ...change };
}

/** Presses the button, and gives the address and cookies with which the provider sends back. */
async function leaveFor(provider: SignInProvider) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/auth/sign-in/social',
    headers: { origin: ORIGIN },
    payload: {
      provider,
      callbackURL: '/notes/abc',
      errorCallbackURL: `/notes/abc?sign-in-failed=${provider}`,
    },
  });
  const target = new URL(response.json<{ url: string }>().url);
  const back = new URL(target.searchParams.get('redirect_uri') ?? '');
  back.searchParams.set('state', target.searchParams.get('state') ?? '');
  return { back, cookie: cookiesOf(response) };
}

async function returnWith(
  { back, cookie }: Awaited<ReturnType<typeof leaveFor>>,
  answer: Record<string, string>,
) {
  for (const [name, value] of Object.entries(answer)) back.searchParams.set(name, value);
  const response = await app.inject({ url: back.pathname + back.search, headers: { cookie } });
  expect(response.statusCode).toBe(302);
  const target = new URL(response.headers.location ?? '', ORIGIN);
  return { target, cookie: cookiesOf(response) };
}

async function signInWith(provider: SignInProvider, person: ProviderPerson) {
  return returnWith(await leaveFor(provider), { code: codeFor(person) });
}

function cookiesOf(response: { cookies: { name: string; value: string }[] }): string {
  return response.cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
}

async function accountOf(cookie: string): Promise<Account> {
  return (await app.inject({ url: '/api/account', headers: { cookie } })).json<Account>();
}

test.each(['google', 'github'] as const)(
  '%s gives an account, the same one every time, and goes back to the page',
  async (provider) => {
    const person = newPerson();
    const first = await signInWith(provider, person);
    expect(first.target.href).toBe(`${ORIGIN}/notes/abc`);
    const account = await accountOf(first.cookie);
    expect(account.user).toMatchObject({ name: 'Meera Nair', email: person.email });
    expect(account.workspaces).toMatchObject([{ kind: 'personal', role: 'owner' }]);
    const second = await signInWith(provider, person);
    expect(await accountOf(second.cookie)).toEqual(account);
  },
);

test('Google and GitHub with one address are one account', async () => {
  const person = newPerson();
  const google = await accountOf((await signInWith('google', person)).cookie);
  const github = await accountOf((await signInWith('github', person)).cookie);
  expect(github).toEqual(google);
});

test('an address that GitHub has not verified does not open the account that has it', async () => {
  const person = newPerson();
  await signInWith('google', person);
  const { target, cookie } = await signInWith('github', { ...person, isVerified: false });
  expect(target.pathname + target.search).toBe(
    '/notes/abc?sign-in-failed=github&error=account_not_linked',
  );
  expect(await accountOf(cookie)).toEqual({ error: 'Sign in to continue.' });
});

test('what was shared with an address is there after the first sign-in', async () => {
  const person = newPerson();
  const asha = await signIn(app, 'asha');
  const workspaceId = (await accountOf(asha.cookie)).workspaces[0]?.id ?? '';
  await addPerson(database.db, {
    place: { type: 'team', id: workspaceId },
    email: person.email,
    role: 'editor',
    invitedBy: asha.id,
  });
  const { cookie } = await signInWith('github', person);
  expect((await accountOf(cookie)).workspaces).toContainEqual(
    expect.objectContaining({ id: workspaceId, role: 'editor' }),
  );
});

test('someone who cancels comes back to the sign-in screen', async () => {
  const { target } = await returnWith(await leaveFor('google'), { error: 'access_denied' });
  expect(target.pathname).toBe('/notes/abc');
  expect(target.searchParams.get('sign-in-failed')).toBe('google');
});

test('a sign-in that is no longer known ends at the app, not on a page of the library', async () => {
  const left = await leaveFor('github');
  left.back.searchParams.set('state', 'forgotten');
  const { target } = await returnWith(left, { code: codeFor(newPerson()) });
  expect(target.origin + target.pathname).toBe(`${ORIGIN}/`);
  expect(target.searchParams.get('sign-in-failed')).toBe('expired');
});

test('someone else cannot finish a sign-in that was started in another browser', async () => {
  const left = await leaveFor('google');
  const { cookie } = await returnWith({ ...left, cookie: '' }, { code: codeFor(newPerson()) });
  expect(await accountOf(cookie)).toEqual({ error: 'Sign in to continue.' });
});
