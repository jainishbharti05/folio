import { ensurePersonalWorkspace, listWorkspaces, type Database } from '@folio/db';
import type { Account } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { requireUser } from './access';

export function registerAccountRoutes(app: FastifyInstance, db: Database): void {
  app.get(
    '/api/account',
    { config: { access: 'signed-in' } },
    async (request): Promise<Account> => {
      const user = requireUser(request);
      await ensurePersonalWorkspace(db, user.id);
      return {
        user: { id: user.id, name: user.name, email: user.email, image: user.image ?? null },
        workspaces: await listWorkspaces(db, user.id),
      };
    },
  );
}
