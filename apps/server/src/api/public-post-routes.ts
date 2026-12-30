import { canReadRevision, findPublicPost, findPublishedPost, type Database } from '@folio/db';
import { postPath } from '@folio/protocol';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { FONT_PATH, readFont } from '../blog/post-fonts';
import { renderNoPost } from '../blog/post-page';
import { PAGE_FILE, revisionFile } from '../blog/publish';
import type { ObjectStore } from '../images/object-store';
import { STORED_TYPE } from '../images/page-images';
import { postHeaders } from './post-headers';

interface PublicPostRoutesOptions {
  db: Database;
  store: ObjectStore | null;
}

const config = { access: 'public' } as const;
const addressSchema = z
  .string()
  .regex(/^[a-z\d-]+-[a-z\d]{10}$/)
  .transform((address) => ({ slug: address.slice(0, -11), publicId: address.slice(-10) }));
const fileSchema = z.object({
  publicId: z.string().regex(/^[a-z\d]{10}$/),
  revisionId: z.guid().toLowerCase(),
  name: z.string().regex(/^\d+-(small|large)\.webp$/),
});

/** A year. Each version of a post has addresses of its own, so a file never changes. */
const FOREVER = 'public, max-age=31536000, immutable';
const A_MONTH = 'public, max-age=2592000';
/** After unpublishing, a cache in between can show a post for this long. */
const A_MINUTE = 'public, max-age=60';

/** What readers get. Nobody has to sign in, and nothing here reads a note. */
export function registerPublicPostRoutes(
  app: FastifyInstance,
  { db, store }: PublicPostRoutesOptions,
): void {
  app.get<{ Params: { address: string } }>('/p/:address', { config }, async (request, reply) => {
    const address = addressSchema.safeParse(request.params.address);
    if (!address.success) return sendNoPost(reply, 404);
    const { slug, publicId } = address.data;
    const post = await findPublicPost(db, publicId);
    if (!post) return sendNoPost(reply, 404);
    const { revisionId } = post;
    if (!revisionId) return sendNoPost(reply, 410);
    if (post.slug !== slug) {
      return reply.header('cache-control', A_MINUTE).redirect(postPath({ ...post, publicId }), 302);
    }

    const tag = `"${revisionId}"`;
    void reply.headers({ 'cache-control': A_MINUTE, etag: tag });
    if (request.headers['if-none-match']?.includes(tag)) return reply.code(304).send();
    const page = await store?.get(revisionFile(publicId, revisionId, PAGE_FILE));
    if (!page) throw new Error(`The files of post ${publicId} are missing.`);
    return reply.headers(postHeaders({ framedBy: "'none'" })).send(page);
  });

  // For people who were sent the address that the author has in the app.
  app.get<{ Params: { pageId: string } }>(
    '/api/posts/:pageId',
    { config },
    async (request, reply) => {
      const pageId = z.guid().toLowerCase().safeParse(request.params.pageId);
      const post = pageId.success ? await findPublishedPost(db, pageId.data) : null;
      if (!post) return reply.code(404).send({ error: 'There is no published post.' });
      return reply.header('cache-control', 'no-store').send({ path: postPath(post) });
    },
  );

  app.get('/p/files/:publicId/:revisionId/:name', { config }, async (request, reply) => {
    const file = fileSchema.safeParse(request.params);
    if (!file.success) return sendNoFile(reply);
    const { publicId, revisionId, name } = file.data;
    if (!(await canReadRevision(db, publicId, revisionId))) return sendNoFile(reply);
    const image = await store?.get(revisionFile(publicId, revisionId, name));
    if (!image) return sendNoFile(reply);
    return reply
      .type(STORED_TYPE)
      .headers({
        'cache-control': FOREVER,
        'content-security-policy': "default-src 'none'",
        'x-content-type-options': 'nosniff',
      })
      .send(image);
  });

  app.get<{ Params: { name: string } }>(
    `${FONT_PATH}/:name`,
    { config },
    async (request, reply) => {
      const font = await readFont(request.params.name);
      if (!font) return sendNoFile(reply);
      return reply.type('font/woff2').header('cache-control', A_MONTH).send(font);
    },
  );
}

function sendNoPost(reply: FastifyReply, code: 404 | 410): FastifyReply {
  const message = code === 410 ? 'The author unpublished this post' : 'No post at this address';
  return reply
    .code(code)
    .headers({ ...postHeaders({ framedBy: "'none'" }), 'cache-control': 'no-store' })
    .send(renderNoPost(message));
}

function sendNoFile(reply: FastifyReply): FastifyReply {
  return reply.code(404).header('cache-control', 'no-store').send({ error: 'No such file.' });
}
