import {
  claimAwaitedAccess,
  ensurePersonalWorkspace,
  listWorkspaces,
  type Database,
  type SharedPlace,
} from '@folio/db';
import type { Account } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { requireUser } from './access';

interface AccountRoutesOptions {
  db: Database;
  onJoined: (place: SharedPlace) => Promise<void>;
}

export function registerAccountRoutes(
  app: FastifyInstance,
  { db, onJoined }: AccountRoutesOptions,
): void {
  // The app asks for this first, so someone who was waited for has their notes from the start.
  app.get(
    '/api/account',
    { config: { access: 'signed-in' } },
    async (request): Promise<Account> => {
      const user = requireUser(request);
      await ensurePersonalWorkspace(db, user.id);
      for (const place of await claimAwaitedAccess(db, user.id)) await onJoined(place);
      return {
        user: { id: user.id, name: user.name, email: user.email, image: user.image ?? null },
        workspaces: await listWorkspaces(db, user.id),
      };
    },
  );
}
