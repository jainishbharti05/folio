import { listChangedPages, projectTasks, type Database } from '@folio/db';
import type { Logger } from 'pino';
import { readTasks } from './read-tasks';

const PAGES_PER_RUN = 100;
const RETRY_BROKEN_PAGE_MS = 60_000;

/** A job that refreshes the tasks and reminders of every page that was edited. */
export function createTaskProjection(db: Database, log: Logger): () => Promise<void> {
  /** Pages that failed, and when to try them again. They must not hold up the others. */
  const broken = new Map<string, number>();

  return async () => {
    for (const pageId of await listChangedPages(db, PAGES_PER_RUN + broken.size)) {
      if ((broken.get(pageId) ?? 0) > Date.now()) continue;
      try {
        await projectTasks(db, pageId, readTasks);
        broken.delete(pageId);
      } catch (error) {
        broken.set(pageId, Date.now() + RETRY_BROKEN_PAGE_MS);
        log.error({ err: error, pageId }, 'The tasks of a page could not be read');
      }
    }
  };
}
