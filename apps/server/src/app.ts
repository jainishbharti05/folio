import { createDatabase, createPool } from '@folio/db';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { enforceRouteAccess, enforceSameOrigin } from './api/access';
import { registerAccountRoutes } from './api/account-routes';
import { registerAuthRoutes } from './api/auth-routes';
import { createAuth } from './auth';
import type { Config } from './config';

export function createApp(config: Config, options: FastifyServerOptions = {}): FastifyInstance {
  const app = Fastify(options);
  const pool = createPool(config.databaseUrl, (error) =>
    app.log.warn({ err: error }, 'A database connection broke while idle'),
  );
  const db = createDatabase(pool);
  const auth = createAuth(config, pool);

  enforceSameOrigin(app, config.appOrigin);
  enforceRouteAccess(app, auth);
  app.get('/api/health', { config: { access: 'public' } }, () => ({ ok: true }));
  registerAuthRoutes(app, auth, config);
  registerAccountRoutes(app, db);

  // The pool is shared with Better Auth, and Kysely only closes a pool it has used.
  app.addHook('onClose', () => pool.end());
  return app;
}
