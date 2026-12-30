import {
  changePageMember,
  changeTeamMember,
  createInvite,
  listInvites,
  listPageMembers,
  listPeopleAround,
  listPeopleWithAccess,
  listTeamMembers,
  type AccessRole,
  type Database,
  type InviteTarget,
  type MemberChange,
  type PageMember,
} from '@folio/db';
import {
  INVITE_DAYS,
  newInviteSchema,
  roleChangeSchema,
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
  type: InviteTarget['type'];
  path: '/api/pages/:id' | '/api/teams/:id';
  requireRole: typeof requirePageRole;
  listMembers: (db: Database, id: string) => Promise<PageMember[]>;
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
  changeMember: async (...change) =>
    (await changePageMember(...change)) ? 'changed' : 'not-a-member',
  listPeople: listPeopleWithAccess,
};
const TEAM: Shared = {
  type: 'team',
  path: '/api/teams/:id',
  requireRole: requireTeamRole,
  listMembers: listTeamMembers,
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
}

function registerFor(
  app: FastifyInstance,
  shared: Shared,
  { db, announceTo }: SharingRoutesOptions,
): void {
  const { type, path, requireRole, listMembers, changeMember, listPeople } = shared;

  app.get(`${path}/sharing`, { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    const { id } = params.data;
    if (!(await requireRole(db, request, reply, id, 'owner'))) return reply;
    const [people, invites] = await Promise.all([
      listMembers(db, id),
      listInvites(db, { type, id }),
    ]);
    const answer: Sharing = {
      people,
      invites: invites.map((invite) => ({ ...invite, expiresAt: invite.expiresAt.toISOString() })),
    };
    return answer;
  });

  app.post(`${path}/invites`, { config }, async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = newInviteSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NOT_FOUND);
    if (!body.success) return reply.code(400).send({ error: 'Choose what the link allows.' });
    const { id } = params.data;
    if (!(await requireRole(db, request, reply, id, 'owner'))) return reply;
    const token = createInviteToken();
    const invite = await createInvite(db, {
      target: { type, id },
      role: body.data.role,
      createdBy: requireUser(request).id,
      tokenHash: hashInviteToken(token),
      validForDays: INVITE_DAYS,
    });
    const answer: CreatedInvite = { ...invite, expiresAt: invite.expiresAt.toISOString(), token };
    return answer;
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
