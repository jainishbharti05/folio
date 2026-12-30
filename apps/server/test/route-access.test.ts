import { createInvite, setPageRole } from '@folio/db';
import { createTestDatabase, insertTestUser, type TestDatabase } from '@folio/db/testing';
import type { FastifyInstance } from 'fastify';
import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

const PUBLIC = [
  'GET /api/auth/*',
  'POST /api/auth/*',
  'GET /api/health',
  'GET /api/sign-in-options',
  'POST /api/development/sign-in',
  'POST /api/invites/look',
];

/** They only ever read or change what belongs to the person who asks. */
const ABOUT_ONESELF = [
  'GET /api/account',
  'GET /api/pages',
  'GET /api/push',
  'POST /api/push/devices',
  'POST /api/push/devices/:id/remove',
  'POST /api/push/devices/:id/test',
  // The token is the right to join.
  'POST /api/invites/accept',
  // Checks the role in the workspace, and answers a refusal with 200. See sync-server.test.ts.
  'POST /api/page-commands',
];

interface PageRoute {
  /** What a stranger, a viewer, an editor and an owner get. */
  statuses: [number, number, number, number];
  payload?: object | Buffer;
  type?: string;
}

/** The body is chosen so that whoever passes the check gets a different answer from the rest. */
const PAGE_ROUTES: Record<string, PageRoute> = {
  'PUT /api/pages/:pageId/images/:imageId': {
    statuses: [404, 403, 503, 503],
    payload: Buffer.from('x'),
    type: 'image/png',
  },
  'GET /api/pages/:pageId/images/:imageId': { statuses: [404, 404, 404, 404] },
  'GET /api/pages/:pageId/sharing': { statuses: [404, 403, 403, 200] },
  'POST /api/pages/:pageId/invites': {
    statuses: [404, 403, 403, 200],
    payload: { role: 'viewer' },
  },
  'POST /api/pages/:pageId/people/:userId': {
    statuses: [404, 403, 403, 200],
    payload: { role: 'editor' },
  },
  'POST /api/invites/:inviteId/revoke': { statuses: [404, 403, 403, 200], payload: {} },
};

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let ben: Person;
const pageId = randomUUID();

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database);
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
  const { db } = database;
  const { id: workspaceId } = await db
    .selectFrom('workspaces')
    .select('id')
    .where('created_by', '=', asha.id)
    .executeTakeFirstOrThrow();
  await db
    .insertInto('pages')
    .values({
      id: pageId,
      workspace_id: workspaceId,
      sort_key: 'a0',
      kind: 'text',
      schema_version: 1,
      created_by: asha.id,
    })
    .execute();
});
afterAll(async () => {
  await app.close();
  await database.drop();
});

test('every route is in one of the lists above', () => {
  const byAccess = Map.groupBy(app.routeAccess.keys(), (route) => app.routeAccess.get(route));
  const known = (routes: string[] | undefined) =>
    (routes ?? []).filter((route) => !route.startsWith('HEAD ')).toSorted();
  expect(known(byAccess.get('public'))).toEqual(PUBLIC.toSorted());
  expect(known(byAccess.get('signed-in'))).toEqual(
    [...ABOUT_ONESELF, ...Object.keys(PAGE_ROUTES)].toSorted(),
  );
});

test.each(Object.entries(PAGE_ROUTES))('%s asks for the right role', async (route, check) => {
  const { db } = database;
  const guest = await insertTestUser(db, 'Guest');
  await setPageRole(db, pageId, guest, 'viewer');
  const invite = await createInvite(db, {
    target: { type: 'page', id: pageId },
    role: 'viewer',
    createdBy: asha.id,
    tokenHash: randomBytes(32),
    validForDays: 7,
  });
  const [method = '', path = ''] = route.split(' ');
  const url = path
    .replace(':pageId', pageId)
    .replace(':imageId', randomUUID())
    .replace(':userId', guest)
    .replace(':inviteId', invite.id);
  const ask = async (cookie?: string) => {
    const response = await app.inject({
      method: method as 'GET',
      url,
      headers: {
        origin: ORIGIN,
        ...(cookie && { cookie }),
        ...(check.type && { 'content-type': check.type }),
      },
      ...(check.payload && { payload: check.payload }),
    });
    return response.statusCode;
  };

  expect(await ask()).toBe(401);
  await db.deleteFrom('page_members').where('user_id', '=', ben.id).execute();
  const statuses = [await ask(ben.cookie)];
  for (const role of ['viewer', 'editor', 'owner'] as const) {
    await setPageRole(db, pageId, ben.id, role);
    statuses.push(await ask(ben.cookie));
  }
  expect(statuses).toEqual(check.statuses);
});
