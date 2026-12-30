import {
  changePageMember,
  changeTeamMember,
  createInvite,
  createTeam,
  setPageRole,
  type AccessRole,
} from '@folio/db';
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
  'GET /api/posts/:pageId',
  'GET /p/:address',
  'GET /p/files/:publicId/:revisionId/:name',
  'GET /p/fonts/:name',
  'GET /s/:token',
  'GET /s/:token/images/:imageId',
];

/** They only ever read or change what belongs to the person who asks. */
const ABOUT_ONESELF = [
  'GET /api/account',
  'GET /api/pages',
  'GET /api/push',
  'POST /api/people/search',
  'POST /api/push/devices',
  'POST /api/push/devices/:id/remove',
  'POST /api/push/devices/:id/test',
  // The token is the right to join.
  'POST /api/invites/accept',
  // Checks the role in the workspace, and answers a refusal with 200. See sync-server.test.ts.
  'POST /api/page-commands',
  'POST /api/teams',
];

interface CheckedRoute {
  /** What a stranger, a viewer, an editor and an owner get. */
  statuses: [number, number, number, number];
  payload?: object | Buffer;
  type?: string;
}

/** The body is chosen so that whoever passes the check gets a different answer from the rest. */
const PAGE_ROUTES: Record<string, CheckedRoute> = {
  'PUT /api/pages/:pageId/images/:imageId': {
    statuses: [404, 403, 503, 503],
    payload: Buffer.from('x'),
    type: 'image/png',
  },
  'GET /api/pages/:pageId/images/:imageId': { statuses: [404, 404, 404, 404] },
  'GET /api/pages/:id/sharing': { statuses: [404, 403, 403, 200] },
  'POST /api/pages/:id/people': {
    statuses: [404, 403, 403, 200],
    payload: { email: 'someone@example.com', role: 'viewer' },
  },
  'POST /api/pages/:id/waiting/remove': {
    statuses: [404, 403, 403, 200],
    payload: { email: 'someone@example.com' },
  },
  'POST /api/pages/:id/public-link': {
    statuses: [404, 403, 403, 200],
    payload: { isOn: true },
  },
  'POST /api/pages/:id/people/:userId': {
    statuses: [404, 403, 403, 200],
    payload: { role: 'editor' },
  },
  'GET /api/pages/:id/post': { statuses: [404, 403, 403, 200] },
  'GET /api/pages/:id/post/preview': { statuses: [404, 403, 403, 200] },
  'POST /api/pages/:id/post/draft': { statuses: [404, 403, 403, 400], payload: {} },
  'POST /api/pages/:id/post/publish': { statuses: [404, 403, 403, 400], payload: {} },
  'POST /api/pages/:id/post/unpublish': { statuses: [404, 403, 403, 200], payload: {} },
  'POST /api/pages/:id/workspace': { statuses: [404, 403, 403, 400], payload: {} },
};

const TEAM_ROUTES: Record<string, CheckedRoute> = {
  'GET /api/teams/:id/sharing': { statuses: [404, 403, 403, 200] },
  'POST /api/teams/:id/people': {
    statuses: [404, 403, 403, 200],
    payload: { email: 'someone@example.com', role: 'viewer' },
  },
  'POST /api/teams/:id/waiting/remove': {
    statuses: [404, 403, 403, 200],
    payload: { email: 'someone@example.com' },
  },
  'POST /api/teams/:id/invites': {
    statuses: [404, 403, 403, 200],
    payload: { role: 'viewer' },
  },
  'POST /api/teams/:id/people/:userId': {
    statuses: [404, 403, 403, 200],
    payload: { role: 'editor' },
  },
  'POST /api/teams/:id': { statuses: [404, 403, 403, 400], payload: {} },
  'POST /api/teams/:id/delete': { statuses: [404, 403, 403, 409], payload: {} },
  'POST /api/invites/:inviteId/revoke': { statuses: [404, 403, 403, 200], payload: {} },
};

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let ben: Person;
const pageId = randomUUID();
let teamId: string;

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
  teamId = await createTeam(db, { name: 'Clinic team', cover: null, createdBy: asha.id });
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
    [...new Set([...ABOUT_ONESELF, ...Object.keys({ ...PAGE_ROUTES, ...TEAM_ROUTES })])].toSorted(),
  );
});

interface Place {
  id: string;
  setRole: (userId: string, role: AccessRole) => Promise<unknown>;
  remove: (userId: string) => Promise<unknown>;
}

const page: Place = {
  id: pageId,
  setRole: (userId, role) => setPageRole(database.db, pageId, userId, role),
  remove: (userId) => changePageMember(database.db, pageId, userId, null),
};
const team = (): Place => ({
  id: teamId,
  setRole: (user_id, role) =>
    database.db
      .insertInto('workspace_members')
      .values({ workspace_id: teamId, user_id, role })
      .onConflict((conflict) => conflict.columns(['workspace_id', 'user_id']).doUpdateSet({ role }))
      .execute(),
  remove: (userId) => changeTeamMember(database.db, teamId, userId, null),
});

test.each(Object.entries(PAGE_ROUTES))('%s asks for the right role', (route, check) =>
  checkRoute(page, route, check),
);
test.each(Object.entries(TEAM_ROUTES))('for a team, %s asks for the right role', (route, check) =>
  checkRoute(team(), route, check),
);

async function checkRoute(place: Place, route: string, check: CheckedRoute): Promise<void> {
  const { db } = database;
  const guest = await insertTestUser(db, 'Guest');
  await place.setRole(guest, 'viewer');
  const invite = await createInvite(db, {
    teamId,
    role: 'viewer',
    createdBy: asha.id,
    tokenHash: randomBytes(32),
    validForDays: 7,
  });
  const [method = '', path = ''] = route.split(' ');
  const url = path
    .replace(/:id|:pageId/, place.id)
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
  await place.remove(ben.id);
  const statuses = [await ask(ben.cookie)];
  for (const role of ['viewer', 'editor', 'owner'] as const) {
    await place.setRole(ben.id, role);
    statuses.push(await ask(ben.cookie));
  }
  expect(statuses).toEqual(check.statuses);
}
