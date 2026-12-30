import { deleteExpiredRevision, listExpiredRevisions, type Database } from '@folio/db';
import type { Logger } from 'pino';
import type { ObjectStore } from '../images/object-store';

const REVISIONS_PER_RUN = 50;

/** Deletes the files of posts that are unpublished, and of versions that were replaced. */
export async function deleteExpiredPosts(
  db: Database,
  store: ObjectStore,
  log: Logger,
): Promise<void> {
  for (const revisionId of await listExpiredRevisions(db, REVISIONS_PER_RUN)) {
    const isDeleted = await deleteExpiredRevision(db, revisionId, async (files) => {
      for (const file of files) await store.delete(file);
    });
    if (isDeleted) log.info({ revisionId }, 'Deleted a version of a post');
  }
}
