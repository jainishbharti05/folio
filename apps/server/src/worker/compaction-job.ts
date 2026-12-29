import { compactPage, listPagesToCompact, type CompactionPolicy, type Database } from '@folio/db';
import type { Logger } from 'pino';
import { mergeDocument } from './merge-document';

const POLICY: CompactionPolicy = { updates: 200, oldAfterMinutes: 10, updatesWhenOld: 20 };
const PAGES_PER_RUN = 50;

/** One page that can't be compacted must not stop the others. Its updates stay as they are. */
export async function compactPages(db: Database, log: Logger, policy = POLICY): Promise<void> {
  for (const pageId of await listPagesToCompact(db, policy, PAGES_PER_RUN)) {
    try {
      const result = await compactPage(db, pageId, mergeDocument);
      if (result) log.info({ pageId, ...result }, 'Compacted a page');
    } catch (error) {
      log.error({ err: error, pageId }, 'A page could not be compacted');
    }
  }
}
