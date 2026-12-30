import { findLinkedPage, type Database } from '@folio/db';
import { IMAGE_WIDTHS, SHARED_NOTE_PATH, type ImageSize } from '@folio/protocol';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { renderNoPost } from '../blog/post-page';
import { renderSharedNote } from '../blog/shared-note';
import type { ObjectStore } from '../images/object-store';
import { readImage, STORED_TYPE } from '../images/page-images';
import { postHeaders } from './post-headers';

interface SharedNoteRoutesOptions {
  db: Database;
  store: ObjectStore | null;
}

const config = { access: 'public' } as const;
const tokenSchema = z.string().regex(/^[\w-]{22}$/);
const imageSchema = z.object({ token: tokenSchema, imageId: z.guid().toLowerCase() });
const querySchema = z.object({
  size: z.enum(Object.keys(IMAGE_WIDTHS) as ImageSize[]).default('large'),
});

/**
 * No copy anywhere, so turning the link off counts at once. The address is a secret: search
 * engines must not list it, and pages that are linked in the note must not learn it.
 */
const PRIVATE = {
  'cache-control': 'private, no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
};

/** For logs. Whoever knows the address of a shared note can read it. */
export function withoutSecret(url: string): string {
  return url.replace(/^\/s\/[^/?]+/, `${SHARED_NOTE_PATH}/hidden`);
}

/** Notes that anyone with the address can read, as they are now. Nobody has to sign in. */
export function registerSharedNoteRoutes(
  app: FastifyInstance,
  { db, store }: SharedNoteRoutesOptions,
): void {
  app.get<{ Params: { token: string } }>(
    `${SHARED_NOTE_PATH}/:token`,
    { config },
    async (request, reply) => {
      const token = tokenSchema.safeParse(request.params.token);
      const page = token.success ? await findLinkedPage(db, token.data) : null;
      if (!token.success || !page) return sendNoNote(reply);
      const addressOfImage = (imageId: string, size: ImageSize) =>
        `${SHARED_NOTE_PATH}/${token.data}/images/${imageId}?size=${size}`;
      return reply
        .headers({ ...postHeaders({ framedBy: "'none'" }), ...PRIVATE })
        .send(await renderSharedNote(db, page, addressOfImage));
    },
  );

  app.get(`${SHARED_NOTE_PATH}/:token/images/:imageId`, { config }, async (request, reply) => {
    const params = imageSchema.safeParse(request.params);
    const query = querySchema.safeParse(request.query);
    const page = params.success ? await findLinkedPage(db, params.data.token) : null;
    const image =
      params.success && query.success && page && store
        ? await readImage(
            db,
            store,
            { pageId: page.pageId, id: params.data.imageId },
            query.data.size,
          )
        : null;
    void reply.headers(PRIVATE);
    if (!image) return reply.code(404).send({ error: 'There is no such image.' });
    return reply
      .type(STORED_TYPE)
      .headers({
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'",
      })
      .send(image);
  });
}

function sendNoNote(reply: FastifyReply): FastifyReply {
  return reply
    .code(404)
    .headers({ ...postHeaders({ framedBy: "'none'" }), ...PRIVATE })
    .send(renderNoPost('This link no longer works'));
}
