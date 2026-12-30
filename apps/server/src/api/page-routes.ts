import { applyPageCommand, listPages, listWorkspacesWithPeople, type Database } from '@folio/db';
import { pageCommandSchema, type CommandResult, type PageListing } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { requireUser } from './access';

interface PageRoutesOptions {
  db: Database;
  onListChange: (pageId: string) => Promise<void>;
}

export function registerPageRoutes(
  app: FastifyInstance,
  { db, onListChange }: PageRoutesOptions,
): void {
  app.get(
    '/api/pages',
    { config: { access: 'signed-in' } },
    async (request): Promise<PageListing> => {
      const { id } = requireUser(request);
      const [workspaces, rows] = await Promise.all([
        listWorkspacesWithPeople(db, id),
        listPages(db, id),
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
      };
    },
  );

  app.post(
    '/api/page-commands',
    { config: { access: 'signed-in' } },
    async (request, reply): Promise<CommandResult | { error: string }> => {
      const command = pageCommandSchema.safeParse(request.body);
      if (!command.success) return reply.code(400).send({ error: 'This change is not readable.' });
      const result = await applyPageCommand(db, requireUser(request).id, command.data);
      if (result.applied) await onListChange(command.data.change.pageId);
      return result;
    },
  );
}
