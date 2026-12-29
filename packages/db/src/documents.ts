import { sql } from 'kysely';
import type { Database } from './database';

export interface StoredDocument {
  /** The version of the app this page needs at least. */
  schemaVersion: number;
  /** Yjs updates that together make the document. */
  updates: Uint8Array[];
}

/** Null if there is no such page. Sees the page before or after a compaction, never between. */
export async function loadDocument(db: Database, pageId: string): Promise<StoredDocument | null> {
  return db
    .transaction()
    .setIsolationLevel('repeatable read')
    .execute(async (trx) => {
      const page = await trx
        .selectFrom('pages')
        .select('schema_version')
        .where('id', '=', pageId)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!page) return null;
      return {
        schemaVersion: page.schema_version,
        updates: await readStoredUpdates(trx, pageId),
      };
    });
}

/** One statement, so it sees the page before or after a compaction on its own. */
export async function readStoredUpdates(db: Database, pageId: string): Promise<Uint8Array[]> {
  const { rows } = await sql<{ update: Buffer }>`
    SELECT state AS update, 0 AS id FROM page_snapshots WHERE page_id = ${pageId}
    UNION ALL
    SELECT update, id FROM page_updates WHERE page_id = ${pageId}
    ORDER BY id
  `.execute(db);
  return rows.map((row) => row.update);
}

export interface NewUpdate {
  authorId: string;
  update: Uint8Array;
}

/**
 * Stores edits of one page, all or none. `schemaVersion` is the newest app version among
 * their authors, because their edits may contain blocks that older versions don't know. The
 * worker finds the page through `page_changes` and refreshes what is derived from it.
 */
export async function appendUpdates(
  db: Database,
  pageId: string,
  updates: readonly NewUpdate[],
  schemaVersion: number,
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('page_updates')
      .values(
        updates.map(({ authorId, update }) => ({
          page_id: pageId,
          author_id: authorId,
          update: Buffer.from(update),
        })),
      )
      .execute();
    await trx
      .updateTable('pages')
      .set({ schema_version: schemaVersion })
      .where('id', '=', pageId)
      .where('schema_version', '<', schemaVersion)
      .execute();
    await trx.insertInto('page_changes').values({ page_id: pageId }).execute();
  });
}

export interface StoredSummary {
  title: string;
  preview: string;
  cover: unknown;
}

/** Copies what lists show from the document to the page row. */
export async function saveSummary(
  db: Database,
  pageId: string,
  { title, preview, cover }: StoredSummary,
): Promise<void> {
  await db
    .updateTable('pages')
    .set({ title, preview, cover: JSON.stringify(cover), updated_at: sql<Date>`now()` })
    .where('id', '=', pageId)
    .execute();
}
