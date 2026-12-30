import { deleteExpiredPage, listExpiredPages, type Database } from '@folio/db';
import { KEEP_DELETED_DAYS } from '@folio/protocol';
import type { Logger } from 'pino';
import type { ObjectStore } from '../images/object-store';
import { deleteImageFiles } from '../images/page-images';

const PAGES_PER_RUN = 50;

/** Deletes notes for good that nobody restored in time, with their images. */
export async function deleteExpiredPages(
  db: Database,
  store: ObjectStore,
  log: Logger,
): Promise<void> {
  for (const page of await listExpiredPages(db, KEEP_DELETED_DAYS, PAGES_PER_RUN)) {
    const isDeleted = await deleteExpiredPage(db, page, KEEP_DELETED_DAYS, (image) =>
      deleteImageFiles(store, image),
    );
    if (isDeleted) log.info({ pageId: page.id }, 'Deleted a page for good');
  }
}
