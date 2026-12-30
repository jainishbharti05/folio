import { listStoredImages, readPostSource, type Database, type LinkedPage } from '@folio/db';
import type { ImageSize } from '@folio/protocol';
import { buildPost } from './build-post';
import { renderSharedPage } from './post-page';

/** The note as it is now, in the look of a post, for someone who only has its address. */
export async function renderSharedNote(
  db: Database,
  { pageId, sharedBy }: LinkedPage,
  addressOfImage: (imageId: string, size: ImageSize) => string,
): Promise<string> {
  const { updates } = await readPostSource(db, pageId);
  const stored = await listStoredImages(db, pageId);
  const content = buildPost(updates, stored, ({ id }, size) => addressOfImage(id, size));
  return renderSharedPage({ ...content, sharedBy });
}
