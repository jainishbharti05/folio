import { getEffectiveRole, type Database } from '@folio/db';
import { IMAGE_LIMITS, IMAGE_TYPES, imagePath, IMAGE_WIDTHS } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { UnreadableImage } from '../images/convert-image';
import type { ObjectStore } from '../images/object-store';
import { addImage, readImage, STORED_TYPE } from '../images/page-images';
import { requireUser } from './access';

interface ImageRoutesOptions {
  db: Database;
  /** Null if no object store is set up. Images then stay on the devices that added them. */
  store: ObjectStore | null;
  /** People who see an empty place for this image can fetch it now. */
  onAdded: (pageId: string) => Promise<void>;
}

const PATH = imagePath(':pageId', ':imageId');
const access = { config: { access: 'signed-in' } } as const;
const paramsSchema = z
  .object({ pageId: z.guid().toLowerCase(), imageId: z.guid().toLowerCase() })
  .transform(({ pageId, imageId }) => ({ pageId, id: imageId }));
const querySchema = z.object({
  size: z.enum(Object.keys(IMAGE_WIDTHS) as (keyof typeof IMAGE_WIDTHS)[]).default('large'),
});

export function registerImageRoutes(
  app: FastifyInstance,
  { db, store, onAdded }: ImageRoutesOptions,
): void {
  // Only for these routes, so nothing else has to deal with files of this size.
  void app.register((routes, _options, done) => {
    routes.addContentTypeParser(
      [...IMAGE_TYPES],
      { parseAs: 'buffer', bodyLimit: IMAGE_LIMITS.bytes },
      (_request, body, parsed) => parsed(null, body),
    );

    routes.put(PATH, { ...access, bodyLimit: IMAGE_LIMITS.bytes }, async (request, reply) => {
      const key = paramsSchema.safeParse(request.params);
      if (!key.success || !Buffer.isBuffer(request.body)) {
        return reply.code(400).send({ error: 'This is not an image.' });
      }
      const user = requireUser(request);
      const role = await getEffectiveRole(db, key.data.pageId, user.id);
      if (role === null) return reply.code(404).send({ error: 'There is no such note.' });
      if (role === 'viewer') return reply.code(403).send({ error: 'You can only read this note.' });
      if (!store) return reply.code(503).send({ error: 'There is no place to store images.' });
      try {
        const image = { ...key.data, uploadedBy: user.id, file: request.body };
        const isStored = await addImage(db, store, image);
        if (!isStored) return await reply.code(409).send({ error: 'This id is taken.' });
      } catch (error) {
        if (!(error instanceof UnreadableImage)) throw error;
        return reply.code(422).send({ error: error.message });
      }
      await onAdded(key.data.pageId);
      return { stored: true };
    });

    routes.get(PATH, access, async (request, reply) => {
      const key = paramsSchema.safeParse(request.params);
      const query = querySchema.safeParse(request.query);
      const missing = () => reply.code(404).send({ error: 'There is no such image.' });
      if (!key.success || !query.success) return missing();
      const role = await getEffectiveRole(db, key.data.pageId, requireUser(request).id);
      if (role === null || !store) return missing();
      const image = await readImage(db, store, key.data, query.data.size);
      if (!image) return missing();
      return (
        reply
          .type(STORED_TYPE)
          .header('x-content-type-options', 'nosniff')
          .header('content-security-policy', "default-src 'none'")
          // The app keeps images itself. A copy in the browser's cache would outlive the access.
          .header('cache-control', 'private, no-store')
          .send(image)
      );
    });
    done();
  });
}
