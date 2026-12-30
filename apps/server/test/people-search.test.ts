import { addPerson, createTeam } from '@folio/db';
import { createTestDatabase, insertTestUser, type TestDatabase } from '@folio/db/testing';
import { GOOGLE_CONTACT_SCOPES, type SuggestedPeople } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let ben: Person;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database, { google: { clientId: 'folio', clientSecret: 'secret' } });
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
  const teamId = await createTeam(database.db, { name: 'Clinic', cover: null, createdBy: asha.id });
  const place = { type: 'team' as const, id: teamId };
  await addPerson(database.db, {
    place,
    email: 'ben@example.com',
    role: 'editor',
    invitedBy: asha.id,
  });
  await insertTestUser(database.db, 'Bena Stranger');
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await database.db.deleteFrom('account').where('providerId', '=', 'google').execute();
});

async function search(person: Person, query: string): Promise<SuggestedPeople> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/people/search',
    headers: { origin: ORIGIN, cookie: person.cookie },
    payload: { query },
  });
  return response.json<SuggestedPeople>();
}

async function allowContacts(scope = GOOGLE_CONTACT_SCOPES.join(','), minutesLeft = 30) {
  await database.pool.query(
    `INSERT INTO "account" ("id", "accountId", "providerId", "userId", "accessToken",
       "refreshToken", "accessTokenExpiresAt", "scope", "updatedAt")
     VALUES ($1, 'asha-at-google', 'google', $2, 'first-token', 'refresh', $3, $4, now())`,
    [randomUUID(), asha.id, new Date(Date.now() + minutesLeft * 60_000), scope],
  );
}

/** Stands in for Google, which can't be reached from a test. */
function answerAsGoogle(answer: (url: URL, request: Request) => Response) {
  const fetchStub = vi.fn((input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    return Promise.resolve(answer(new URL(request.url), request));
  });
  vi.stubGlobal('fetch', fetchStub);
  return fetchStub;
}

const contact = (name: string | null, ...emails: string[]) => ({
  person: {
    ...(name && { names: [{ displayName: name }] }),
    emailAddresses: emails.map((value) => ({ value })),
  },
});

test('people from own teams are suggested, by any part of the name or address', async () => {
  expect(await search(asha, 'oka')).toEqual({
    people: [{ name: 'Ben Okafor', email: 'ben@example.com' }],
    googleContacts: 'available',
  });
  expect((await search(asha, 'k')).people).toHaveLength(1);
  expect((await search(asha, '%')).people).toEqual([]);
});

test('everyone else with an account is suggested from two letters on, after them', async () => {
  const names = async (person: Person, query: string) =>
    (await search(person, query)).people.map(({ name }) => name);
  expect(await names(asha, 'ben')).toEqual(['Ben Okafor', 'Bena Stranger']);
  expect(await names(asha, 'STRANGER')).toEqual(['Bena Stranger']);
  expect(await names(ben, 'ash')).toEqual(['Asha Rao']);
  expect(await names(ben, 'asha@ex')).toEqual(['Asha Rao']);
  // One letter, and the part after the @, would list nearly everybody.
  expect(await names(ben, 'a')).toEqual([]);
  expect(await names(ben, 'example')).toEqual([]);
  expect(await names(ben, 'ben')).not.toContain('Ben Okafor');
});

test('an address that nobody has verified is not suggested', async () => {
  const id = await insertTestUser(database.db, 'Zoya Unverified');
  await database.db
    .updateTable('user')
    .set({ emailVerified: false })
    .where('id', '=', id)
    .execute();
  expect((await search(asha, 'zoya')).people).toEqual([]);
});

test('contacts come from both lists of Google, without anyone twice', async () => {
  await allowContacts();
  const google = answerAsGoogle((url, request) => {
    expect(request.headers.get('authorization')).toBe('Bearer first-token');
    expect(url.searchParams.get('query')).toBe('be');
    const isSaved = url.pathname === '/v1/people:searchContacts';
    return Response.json({
      results: isSaved
        ? [contact('Ben from work', 'Ben@example.com', 'ben@work.example')]
        : [contact(null, 'bella@example.com'), contact('Me', 'asha@example.com')],
    });
  });
  expect(await search(asha, 'be')).toEqual({
    people: [
      { name: 'Ben Okafor', email: 'ben@example.com' },
      { name: 'Bena Stranger', email: expect.any(String) as string },
      { name: 'Ben from work', email: 'ben@work.example' },
      { name: '', email: 'bella@example.com' },
    ],
    googleContacts: 'connected',
  });
  expect(google).toHaveBeenCalledTimes(2);
});

test('an old token is renewed, and the new one is stored encrypted', async () => {
  await allowContacts(undefined, -5);
  answerAsGoogle((url, request) => {
    if (url.hostname === 'oauth2.googleapis.com') {
      return Response.json({ access_token: 'second-token', expires_in: 3600 });
    }
    expect(request.headers.get('authorization')).toBe('Bearer second-token');
    return Response.json({});
  });
  expect((await search(asha, 'x')).googleContacts).toBe('connected');
  const { rows } = await database.pool.query<{ accessToken: string }>(
    `SELECT "accessToken" FROM "account" WHERE "providerId" = 'google'`,
  );
  expect(rows[0]?.accessToken).toBeTruthy();
  expect(rows[0]?.accessToken).not.toContain('second-token');
});

test('people from Folio are suggested whatever happens at Google', async () => {
  const states: string[] = [];
  const ask = async () => {
    const { people, googleContacts } = await search(asha, 'oka');
    expect(people).toHaveLength(1);
    states.push(googleContacts);
  };
  // Signed in with Google, but without the permission.
  await allowContacts('openid,email');
  await ask();
  await database.db.deleteFrom('account').where('providerId', '=', 'google').execute();
  await allowContacts();
  answerAsGoogle(() => new Response('', { status: 401 }));
  await ask();
  answerAsGoogle(() => new Response('People API has not been used', { status: 403 }));
  await ask();
  expect(states).toEqual(['available', 'available', 'failed']);
});
