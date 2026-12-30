import { getEffectiveRole, type AccessRole, type Database } from '@folio/db';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Auth } from '../auth';
import { toWebHeaders } from './web-http';

export type RouteAccess = 'public' | 'signed-in';
export type SessionUser = Auth['$Infer']['Session']['user'];

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: RouteAccess;
  }
  interface FastifyInstance {
    /** Every route with who may call it, for a test that no check was forgotten. */
    routeAccess: Map<string, RouteAccess>;
  }
  interface FastifyRequest {
    sessionUser: SessionUser | null;
  }
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Refuses changes sent by another website, which would carry this person's cookie. */
export function enforceSameOrigin(app: FastifyInstance, appOrigin: string): void {
  app.addHook('onRequest', async (request, reply) => {
    if (READ_METHODS.has(request.method) || request.headers.origin === appOrigin) return;
    return reply.code(403).send({ error: 'This request came from another site.' });
  });
}

/**
 * Every route must say who may call it. Forgetting to is an error when the server
 * starts, not a hole found later.
 */
export function enforceRouteAccess(app: FastifyInstance, auth: Auth): void {
  app.decorateRequest('sessionUser', null);
  app.decorate('routeAccess', new Map<string, RouteAccess>());

  app.addHook('onRoute', (route) => {
    if (!route.config?.access) throw new Error(`Route ${route.url} does not declare its access.`);
    for (const method of [route.method].flat()) {
      app.routeAccess.set(`${method} ${route.url}`, route.config.access);
    }
  });

  app.addHook('onRequest', async (request, reply) => {
    if (request.routeOptions.config.access !== 'signed-in') return;
    const session = await auth.api.getSession({ headers: toWebHeaders(request.headers) });
    if (!session) return reply.code(401).send({ error: 'Sign in to continue.' });
    request.sessionUser = session.user;
  });
}

export function requireUser(request: FastifyRequest): SessionUser {
  if (!request.sessionUser) throw new Error('This route is not marked signed-in.');
  return request.sessionUser;
}

const RANK: Record<AccessRole, number> = { viewer: 1, editor: 2, owner: 3 };

/**
 * True if this person has at least this role on the page. Otherwise it has answered the request:
 * someone without any access learns no more than that there is no such note.
 */
export async function requirePageRole(
  db: Database,
  request: FastifyRequest,
  reply: FastifyReply,
  pageId: string,
  needed: AccessRole,
): Promise<boolean> {
  const role = await getEffectiveRole(db, pageId, requireUser(request).id);
  if (role && RANK[role] >= RANK[needed]) return true;
  await (role
    ? reply.code(403).send({ error: `Only an ${needed} of this note can do this.` })
    : reply.code(404).send({ error: 'There is no such note.' }));
  return false;
}
