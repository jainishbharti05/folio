import { startPost, unpublishPage, type Database } from '@folio/db';
import { imagePath, newPostSchema, type PostCheck } from '@folio/protocol';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { checkPost, previewPost, publishPost } from '../blog/publish';
import type { ObjectStore } from '../images/object-store';
import { requirePageRole, requireUser } from './access';
import { postHeaders } from './post-headers';

interface BlogRoutesOptions {
  db: Database;
  /** Null if no object store is set up. Then nothing can be published. */
  store: ObjectStore | null;
  appOrigin: string;
  onListChange: (pageId: string) => Promise<void>;
}

const config = { access: 'signed-in' } as const;
const paramsSchema = z.object({ id: z.guid().toLowerCase() });
const NO_ADDRESS = { error: 'The address can have small letters, digits and single hyphens.' };

/** Turning a note into a post. Only its owners may, because it makes the note public. */
export function registerBlogRoutes(
  app: FastifyInstance,
  { db, store, appOrigin, onListChange }: BlogRoutesOptions,
): void {
  /** Null if the request is answered already. */
  const ownedPage = async (request: FastifyRequest, reply: FastifyReply) => {
    const params = paramsSchema.safeParse(request.params);
    if (!params.success) {
      await reply.code(404).send({ error: 'There is no such note.' });
      return null;
    }
    const { id } = params.data;
    return (await requirePageRole(db, request, reply, id, 'owner')) ? id : null;
  };

  app.get('/api/pages/:id/post', { config }, async (request, reply): Promise<PostCheck> => {
    const pageId = await ownedPage(request, reply);
    return pageId === null ? reply : checkPost(db, pageId);
  });

  app.get('/api/pages/:id/post/preview', { config }, async (request, reply) => {
    const pageId = await ownedPage(request, reply);
    if (pageId === null) return reply;
    const page = await previewPost(
      db,
      pageId,
      requireUser(request),
      (imageId, size) => `${imagePath(pageId, imageId)}?size=${size}`,
    );
    return reply
      .headers({ ...postHeaders({ framedBy: "'self'" }), 'cache-control': 'private, no-store' })
      .send(page);
  });

  /** Keeps the note in the list of drafts, with an address. */
  app.post('/api/pages/:id/post/draft', { config }, async (request, reply) => {
    const pageId = await ownedPage(request, reply);
    if (pageId === null) return reply;
    const body = newPostSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send(NO_ADDRESS);
    await startPost(db, pageId, body.data.slug);
    await onListChange(pageId);
    return {};
  });

  app.post('/api/pages/:id/post/publish', { config }, async (request, reply) => {
    const pageId = await ownedPage(request, reply);
    if (pageId === null) return reply;
    const body = newPostSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send(NO_ADDRESS);
    if (!store) return reply.code(503).send({ error: 'There is no place to store posts.' });
    const { id, name } = requireUser(request);
    const publication = { pageId, author: { id, name }, origin: appOrigin, slug: body.data.slug };
    if (!(await publishPost(db, store, publication))) {
      return reply.code(409).send({ error: 'The note changed hands or was deleted meanwhile.' });
    }
    await onListChange(pageId);
    return {};
  });

  app.post('/api/pages/:id/post/unpublish', { config }, async (request, reply) => {
    const pageId = await ownedPage(request, reply);
    if (pageId === null) return reply;
    await unpublishPage(db, pageId);
    await onListChange(pageId);
    return {};
  });
}
