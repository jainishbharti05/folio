import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Auth } from '../auth';
import { toWebHeaders } from './web-http';

export type RouteAccess = 'public' | 'signed-in';
export type SessionUser = Auth['$Infer']['Session']['user'];

declare module 'fastify' {
  interface FastifyContextConfig {
    access?: RouteAccess;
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

  app.addHook('onRoute', (route) => {
    if (!route.config?.access) throw new Error(`Route ${route.url} does not declare its access.`);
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
