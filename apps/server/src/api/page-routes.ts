import {
  applyPageCommand,
  listDeletedPages,
  listPages,
  listWorkspacesWithPeople,
  type Database,
} from '@folio/db';
import {
  KEEP_DELETED_DAYS,
  pageCommandSchema,
  type CommandResult,
  type PageListing,
} from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { requireUser } from './access';

interface PageRoutesOptions {
  db: Database;
  onListChange: (pageId: string) => Promise<void>;
  announceTo: (userIds: string[]) => Promise<void>;
}

export function registerPageRoutes(
  app: FastifyInstance,
  { db, onListChange, announceTo }: PageRoutesOptions,
): void {
  app.get(
    '/api/pages',
    { config: { access: 'signed-in' } },
    async (request): Promise<PageListing> => {
      const { id } = requireUser(request);
      const [workspaces, rows, deletedRows] = await Promise.all([
        listWorkspacesWithPeople(db, id),
        listPages(db, id),
        listDeletedPages(db, id, KEEP_DELETED_DAYS),
      ]);
      return {
        workspaces,
        pages: rows.map((row) => ({
          ...row,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          post: row.post && {
            ...row.post,
            publishedAt: row.post.publishedAt?.toISOString() ?? null,
          },
        })),
        deletedPages: deletedRows.map((row) => ({
          ...row,
          deletedAt: row.deletedAt.toISOString(),
        })),
      };
    },
  );

  app.post(
    '/api/page-commands',
    { config: { access: 'signed-in' } },
    async (request, reply): Promise<CommandResult | { error: string }> => {
      const command = pageCommandSchema.safeParse(request.body);
      if (!command.success) return reply.code(400).send({ error: 'This change is not readable.' });
      const { id: userId } = requireUser(request);
      const { change } = command.data;
      const result = await applyPageCommand(db, userId, command.data);
      if (!result.applied) return result;
      // A pin is news only for this person's other devices.
      if (change.type === 'pin') await announceTo([userId]);
      else await onListChange(change.pageId);
      return result;
    },
  );
}
