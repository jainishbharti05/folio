import {
  changePageMember,
  createInvite,
  listInvites,
  listPageMembers,
  listPeopleWithAccess,
  type Database,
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
import { requirePageRole, requireUser } from './access';
import { createInviteToken, hashInviteToken } from './invite-token';

interface SharingRoutesOptions {
  db: Database;
  /** Tells these people to look at their list again. */
  announceTo: (userIds: string[]) => Promise<void>;
}

const pageSchema = z.object({ pageId: z.guid().toLowerCase() });
const memberSchema = pageSchema.extend({ userId: z.string() });
const config = { access: 'signed-in' } as const;
const NO_SUCH_NOTE = { error: 'There is no such note.' };

/** Who can open one page. Everyone who can open it sees the names in their page list. */
export function registerSharingRoutes(
  app: FastifyInstance,
  { db, announceTo }: SharingRoutesOptions,
): void {
  app.get('/api/pages/:pageId/sharing', { config }, async (request, reply) => {
    const params = pageSchema.safeParse(request.params);
    if (!params.success) return reply.code(404).send(NO_SUCH_NOTE);
    const { pageId } = params.data;
    if (!(await requirePageRole(db, request, reply, pageId, 'owner'))) return reply;
    const [people, invites] = await Promise.all([
      listPageMembers(db, pageId),
      listInvites(db, { type: 'page', id: pageId }),
    ]);
    const answer: Sharing = {
      people,
      invites: invites.map((invite) => ({ ...invite, expiresAt: invite.expiresAt.toISOString() })),
    };
    return answer;
  });

  app.post('/api/pages/:pageId/invites', { config }, async (request, reply) => {
    const params = pageSchema.safeParse(request.params);
    const body = newInviteSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NO_SUCH_NOTE);
    if (!body.success) return reply.code(400).send({ error: 'Choose what the link allows.' });
    const { pageId } = params.data;
    if (!(await requirePageRole(db, request, reply, pageId, 'owner'))) return reply;
    const token = createInviteToken();
    const invite = await createInvite(db, {
      target: { type: 'page', id: pageId },
      role: body.data.role,
      createdBy: requireUser(request).id,
      tokenHash: hashInviteToken(token),
      validForDays: INVITE_DAYS,
    });
    const answer: CreatedInvite = { ...invite, expiresAt: invite.expiresAt.toISOString(), token };
    return answer;
  });

  app.post('/api/pages/:pageId/people/:userId', { config }, async (request, reply) => {
    const params = memberSchema.safeParse(request.params);
    const body = roleChangeSchema.safeParse(request.body);
    if (!params.success) return reply.code(404).send(NO_SUCH_NOTE);
    if (!body.success) return reply.code(400).send({ error: 'There is no such role.' });
    const { pageId, userId } = params.data;
    const { role } = body.data;
    // Everyone may leave. The rest is for owners.
    const isLeaving = role === null && userId === requireUser(request).id;
    const needed = isLeaving ? 'viewer' : 'owner';
    if (!(await requirePageRole(db, request, reply, pageId, needed))) return reply;
    const isChanged = await changePageMember(db, pageId, userId, role);
    if (!isChanged) return reply.code(404).send({ error: 'The note is not shared with them.' });
    // Also the person who was removed, who isn't in the list any more.
    await announceTo([...new Set([...(await listPeopleWithAccess(db, pageId)), userId])]);
    return {};
  });
}
