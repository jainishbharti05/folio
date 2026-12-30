import {
  addPerson,
  changePageMember,
  changeTeamMember,
  createInvite,
  findPageLink,
  listAwaitedPeople,
  listInvites,
  listPageMembers,
  listPeopleAround,
  listPeopleWithAccess,
  listTeamMembers,
  stopWaitingFor,
  turnOffPageLink,
  turnOnPageLink,
  type AccessRole,
  type Database,
  type MemberChange,
  type PageMember,
  type SharedPlace,
} from '@folio/db';
import {
  INVITE_DAYS,
  newInviteSchema,
  newPersonSchema,
  publicLinkSchema,
  roleChangeSchema,
  SHARED_NOTE_PATH,
  stopWaitingSchema,
  type AddedPerson,
  type CreatedInvite,
  type Sharing,
} from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requirePageRole, requireTeamRole, requireUser } from './access';
import { createInviteToken, hashInviteToken } from './invite-token';

interface SharingRoutesOptions {
  db: Database;
  /** Tells these people to look at their list again. */
  announceTo: (userIds: string[]) => Promise<void>;
}

/** What differs between sharing one note and sharing a team. */
interface Shared {
  type: SharedPlace['type'];
  path: '/api/pages/:id' | '/api/teams/:id';
  requireRole: typeof requirePageRole;
  listMembers: (db: Database, id: string) => Promise<PageMember[]>;
  readLinks: (db: Database, id: string) => Promise<Pick<Sharing, 'invites' | 'publicPath'>>;
  changeMember: (
    db: Database,
    id: string,
    userId: string,
    role: AccessRole | null,
  ) => Promise<MemberChange>;
  /** Everyone whose list may look different after a change. */
  listPeople: (db: Database, id: string) => Promise<string[]>;
}

const PAGE: Shared = {
  type: 'page',
  path: '/api/pages/:id',
  requireRole: requirePageRole,
  listMembers: listPageMembers,
  readLinks: async (db, id) => {
    const token = await findPageLink(db, id);
    return { invites: [], publicPath: token && `${SHARED_NOTE_PATH}/${token}` };
  },
  changeMember: async (...change) =>
    (await changePageMember(...change)) ? 'changed' : 'not-a-member',
  listPeople: listPeopleWithAccess,
};
const TEAM: Shared = {
  type: 'team',
  path: '/api/teams/:id',
  requireRole: requireTeamRole,
  listMembers: listTeamMembers,
  readLinks: async (db, id) => {
    const invites = await listInvites(db, id);
    return {
      invites: invites.map((invite) => ({ ...invite, expiresAt: invite.expiresAt.toISOString() })),
      publicPath: null,
    };
  },
  changeMember: changeTeamMember,
  listPeople: listPeopleAround,
};

const idSchema = z.object({ id: z.guid().toLowerCase() });
const memberSchema = idSchema.extend({ userId: z.string() });
const config = { access: 'signed-in' } as const;
const NOT_FOUND = { error: 'There is nothing at this address.' };

/** Who can open one page, or everything in one team. */
export function registerSharingRoutes(app: FastifyInstance, options: SharingRoutesOptions): void {
  registerFor(app, PAGE, options);
  registerFor(app, TEAM, options);
  registerPublicLink(app, options);
  registerInviteLinks(app, options);
}

function registerFor(
  app: FastifyInstance,
  shared: Shared,
  { db, announceTo }: SharingRoutesOptions,
): void {
  const { type, path, requireRole, listMembers, readLinks, changeMember, listPeople } = shared;

  app.get(`${path}/sharing`, { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    const { id } = params.data;
    if (!(await requireRole(db, request, reply, id, 'owner'))) return reply;
    const [people, waiting, links] = await Promise.all([
      listMembers(db, id),
      listAwaitedPeople(db, { type, id }),
      readLinks(db, id),
    ]);
    const answer: Sharing = { people, waiting, ...links };
    return answer;
  });

  app.post(`${path}/people`, { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = newPersonSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    if (!body.success) return reply.code(400).send({ error: 'This is not an email address.' });
    const { id } = params.data;
    if (!(await requireRole(db, request, reply, id, 'owner'))) return reply;
    const invitedBy = requireUser(request).id;
    const result = await addPerson(db, { place: { type, id }, ...body.data, invitedBy });
    if (result === 'added') await announceTo(await listPeople(db, id));
    const answer: { result: AddedPerson } = { result };
    return answer;
  });

  app.post(`${path}/waiting/remove`, { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = stopWaitingSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    if (!body.success) return reply.code(400).send({ error: 'This is not an email address.' });
    const { id } = params.data;
    if (!(await requireRole(db, request, reply, id, 'owner'))) return reply;
    await stopWaitingFor(db, { type, id }, body.data.email);
    return {};
  });

  app.post(`${path}/people/:userId`, { config }, async (request, reply) => {
    const params = memberSchema.safeParse(request.params);
    const body = roleChangeSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    if (!body.success) return reply.code(400).send({ error: 'There is no such role.' });
    const { id, userId } = params.data;
    const { role } = body.data;
    // Everyone may leave. The rest is for owners.
    const isLeaving = role === null && userId === requireUser(request).id;
    const needed = isLeaving ? 'viewer' : 'owner';
    if (!(await requireRole(db, request, reply, id, needed))) return reply;
    switch (await changeMember(db, id, userId, role)) {
      case 'not-a-member':
        return reply.code(404).send({ error: 'It is not shared with them.' });
      case 'last-owner':
        return reply.code(409).send({ error: 'A team needs an owner.' });
      case 'changed':
        // Also the person who was removed, who isn't in the list any more.
        await announceTo([...new Set([...(await listPeople(db, id)), userId])]);
        return {};
    }
  });
}

/** Turns on or off that anyone with the address can read a note. */
function registerPublicLink(app: FastifyInstance, { db }: SharingRoutesOptions): void {
  app.post('/api/pages/:id/public-link', { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = publicLinkSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    if (!body.success) return reply.code(400).send({ error: 'Say if the link is on.' });
    const { id } = params.data;
    if (!(await requirePageRole(db, request, reply, id, 'owner'))) return reply;
    await (body.data.isOn
      ? turnOnPageLink(db, id, requireUser(request).id)
      : turnOffPageLink(db, id));
    return {};
  });
}

/** Links that let people join a team after signing in. */
function registerInviteLinks(app: FastifyInstance, { db }: SharingRoutesOptions): void {
  app.post('/api/teams/:id/invites', { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = newInviteSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    if (!body.success) return reply.code(400).send({ error: 'Choose what the link allows.' });
    const { id } = params.data;
    if (!(await requireTeamRole(db, request, reply, id, 'owner'))) return reply;
    const token = createInviteToken();
    const invite = await createInvite(db, {
      teamId: id,
      role: body.data.role,
      createdBy: requireUser(request).id,
      tokenHash: hashInviteToken(token),
      validForDays: INVITE_DAYS,
    });
    const answer: CreatedInvite = { ...invite, expiresAt: invite.expiresAt.toISOString(), token };
    return answer;
  });
}
