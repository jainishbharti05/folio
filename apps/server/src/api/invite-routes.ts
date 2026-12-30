import {
  acceptInvite,
  findInvite,
  findInviteTarget,
  revokeInvite,
  type Database,
  type InviteTarget,
} from '@folio/db';
import { inviteTokenSchema, type InviteOffer, type Joined } from '@folio/protocol';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { requirePageRole, requireTeamRole, requireUser } from './access';
import { Attempts } from './attempts';
import { hashInviteToken } from './invite-token';

interface InviteRoutesOptions {
  db: Database;
  onJoined: (target: InviteTarget) => Promise<void>;
}

const FAILURES_PER_MINUTE = 20;
const paramsSchema = z.object({ inviteId: z.guid() });

/** What happens with a link after it was made: looking at it, accepting it, and revoking it. */
export function registerInviteRoutes(
  app: FastifyInstance,
  { db, onJoined }: InviteRoutesOptions,
): void {
  const attempts = new Attempts(FAILURES_PER_MINUTE);

  /** Null if it has answered the request already. */
  const readToken = async (request: FastifyRequest, reply: FastifyReply) => {
    if (attempts.areUsedUp(request.ip)) {
      await reply.code(429).send({ error: 'Too many tries. Wait a minute.' });
      return null;
    }
    const body = inviteTokenSchema.safeParse(request.body);
    return body.success ? hashInviteToken(body.data.token) : Buffer.alloc(0);
  };

  // Public, so people know what they are invited to before they sign in.
  app.post(
    '/api/invites/look',
    { config: { access: 'public' } },
    async (request, reply): Promise<InviteOffer> => {
      const hash = await readToken(request, reply);
      if (!hash) return reply;
      const invite = await findInvite(db, hash);
      if (!invite) {
        attempts.failed(request.ip);
        return { state: 'unknown' };
      }
      const { target, name, cover, role, invitedBy, isOpen } = invite;
      if (!isOpen) return { state: 'ended', invitedBy };
      return { state: 'open', type: target.type, name, cover, role, invitedBy };
    },
  );

  app.post(
    '/api/invites/accept',
    { config: { access: 'signed-in' } },
    async (request, reply): Promise<Joined> => {
      const hash = await readToken(request, reply);
      if (!hash) return reply;
      const target = await acceptInvite(db, hash, requireUser(request).id);
      if (!target) {
        attempts.failed(request.ip);
        return reply.code(410).send({ error: 'This link no longer works.' });
      }
      await onJoined(target);
      return target;
    },
  );

  app.post(
    '/api/invites/:inviteId/revoke',
    { config: { access: 'signed-in' } },
    async (request, reply) => {
      const params = paramsSchema.safeParse(request.params);
      const target = params.success ? await findInviteTarget(db, params.data.inviteId) : null;
      if (!params.success || !target) return reply.code(404).send({ error: 'No such link.' });
      const requireRole = target.type === 'page' ? requirePageRole : requireTeamRole;
      if (!(await requireRole(db, request, reply, target.id, 'owner'))) return reply;
      await revokeInvite(db, params.data.inviteId);
      return {};
    },
  );
}
