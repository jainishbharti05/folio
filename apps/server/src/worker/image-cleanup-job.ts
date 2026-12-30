import { deleteUnusedImage, listUnusedImages, type Database } from '@folio/db';
import type { Logger } from 'pino';
import type { ObjectStore } from '../images/object-store';
import { deleteImageFiles } from '../images/page-images';

/** So Undo still finds the image, and so do edits from a device that was offline for weeks. */
const KEPT_UNUSED_DAYS = 30;
const IMAGES_PER_RUN = 50;

/** Deletes images that no block has used for a while. */
export async function deleteUnusedImages(
  db: Database,
  store: ObjectStore,
  log: Logger,
): Promise<void> {
  for (const key of await listUnusedImages(db, KEPT_UNUSED_DAYS, IMAGES_PER_RUN)) {
    const deleteFiles = () => deleteImageFiles(store, key);
    const isDeleted = await deleteUnusedImage(db, key, KEPT_UNUSED_DAYS, deleteFiles);
    if (isDeleted) log.info(key, 'Deleted an image that no note uses');
  }
}
