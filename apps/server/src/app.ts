import { createDatabase, createPool, listPeopleAround } from '@folio/db';
import Fastify, { type FastifyInstance, type FastifyServerOptions } from 'fastify';
import { enforceRouteAccess, enforceSameOrigin } from './api/access';
import { registerAccountRoutes } from './api/account-routes';
import { registerAuthRoutes } from './api/auth-routes';
import { registerBlogRoutes } from './api/blog-routes';
import { registerImageRoutes } from './api/image-routes';
import { registerPageRoutes } from './api/page-routes';
import { registerInviteRoutes } from './api/invite-routes';
import { registerPeopleRoutes } from './api/people-routes';
import { registerPublicPostRoutes } from './api/public-post-routes';
import { registerPushRoutes } from './api/push-routes';
import { registerSharedNoteRoutes } from './api/shared-note-routes';
import { registerSharingRoutes } from './api/sharing-routes';
import { registerTeamRoutes } from './api/team-routes';
import { toWebHeaders } from './api/web-http';
import { createAuth } from './auth';
import type { Config } from './config';
import { GoogleContacts } from './contacts/google-contacts';
import type { Hosting } from './hosting';
import { createStore } from './images/create-store';
import { createPushSender } from './push/push-sender';
import { ONE_SERVER } from './sync/bus';
import { createRedisBus } from './sync/redis-bus';
import { SyncServer } from './sync/sync-server';

export function createApp(
  config: Config,
  options: FastifyServerOptions = {},
  hosting: Hosting = {},
): FastifyInstance {
  const app = Fastify(options);
  const pool = createPool(config.databaseUrl, (error) =>
    app.log.warn({ err: error }, 'A database connection broke while idle'),
  );
  hosting.preparePool?.(pool);
  const db = createDatabase(pool);
  const auth = createAuth(config, pool);

  enforceSameOrigin(app, config.appOrigin);
  enforceRouteAccess(app, auth);
  app.get('/api/health', { config: { access: 'public' } }, () => ({ ok: true }));
  registerAuthRoutes(app, auth, config);
  registerPushRoutes(app, {
    db,
    publicKey: config.push?.publicKey ?? null,
    sender: config.push && createPushSender(config.push),
  });

  const sync = new SyncServer({
    app,
    db,
    appOrigin: config.appOrigin,
    hosting,
    bus: config.redisUrl ? createRedisBus(config.redisUrl, app.log) : ONE_SERVER,
    authenticate: async ({ headers }) => {
      const session = await auth.api.getSession({ headers: toWebHeaders(headers) });
      return session && { id: session.user.id, name: session.user.name };
    },
  });
  const onListChange = (pageId: string) => sync.announceListChange(pageId);
  const announceTo = (userIds: string[]) => sync.announceTo(userIds);
  registerPageRoutes(app, { db, onListChange, announceTo });
  registerSharingRoutes(app, { db, announceTo });
  registerTeamRoutes(app, { db, announceTo });
  const onTeamJoined = async (teamId: string) => announceTo(await listPeopleAround(db, teamId));
  registerInviteRoutes(app, { db, onJoined: onTeamJoined });
  registerAccountRoutes(app, {
    db,
    onJoined: ({ type, id }) => (type === 'page' ? onListChange(id) : onTeamJoined(id)),
  });
  registerPeopleRoutes(app, {
    db,
    contacts: config.google && new GoogleContacts(db, auth, app.log),
  });

  const store = createStore(config);
  if (!store) {
    app.log.warn(
      'Images stay on the device that adds them, and nothing can be published, because no ' +
        'object store is set up',
    );
  }
  registerImageRoutes(app, { db, store, onAdded: onListChange });
  registerBlogRoutes(app, { db, store, appOrigin: config.appOrigin, onListChange });
  registerPublicPostRoutes(app, { db, store });
  registerSharedNoteRoutes(app, { db, store });

  closeAnsweredConnections(app);

  // The pool is shared with Better Auth, and Kysely only closes a pool it has used.
  app.addHook('onClose', () => pool.end());
  return app;
}

/**
 * Closing waits for every connection, and only ends those that are idle at that moment. One that
 * still gets an answer would then stay open for over a minute, in case of another request.
 */
function closeAnsweredConnections(app: FastifyInstance): void {
  let isClosing = false;
  app.addHook('preClose', (done) => {
    isClosing = true;
    done();
  });
  app.addHook('onResponse', (_request, _reply, done) => {
    if (isClosing) app.server.closeIdleConnections();
    done();
  });
}
