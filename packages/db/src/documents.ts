import { sql } from 'kysely';
import type { Database } from './database';

/** Which part of a page someone has already. */
export interface StoredPart {
  /** Changes each time the page is compacted. */
  generation: string;
  /** The edits that are stored next to the snapshot. */
  rowIds: string[];
}

export interface StoredDocument extends StoredPart {
  /** The version of the app this page needs at least. */
  schemaVersion: number;
  /** Yjs updates that together make the document, or what is missing of it. */
  updates: Uint8Array[];
}

const NOTHING: StoredPart = { generation: '0', rowIds: [] };

/**
 * Null if there is no such page. Sees the page before or after a compaction, never between.
 * With `known`, only the updates that aren't part of it.
 */
export async function loadDocument(
  db: Database,
  pageId: string,
  known: StoredPart = NOTHING,
): Promise<StoredDocument | null> {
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
      const snapshot = await trx
        .selectFrom('page_snapshots')
        .select('generation')
        .select((eb) =>
          eb
            .case()
            .when('generation', '!=', known.generation)
            .then(eb.ref('state'))
            .end()
            .as('state'),
        )
        .where('page_id', '=', pageId)
        .executeTakeFirst();
      const { rows } = await sql<{ id: string; update: Buffer | null }>`
        SELECT id, CASE WHEN id <> ALL(${known.rowIds}::bigint[]) THEN update END AS update
        FROM page_updates WHERE page_id = ${pageId} ORDER BY id
      `.execute(trx);
      const updates = [snapshot?.state, ...rows.map(({ update }) => update)];
      return {
        schemaVersion: page.schema_version,
        generation: snapshot?.generation ?? NOTHING.generation,
        rowIds: rows.map(({ id }) => id),
        updates: updates.filter((update) => update instanceof Uint8Array),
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
 * worker finds the page through `page_changes` and refreshes what is derived from it. Returns
 * the ids of the new rows.
 */
export async function appendUpdates(
  db: Database,
  pageId: string,
  updates: readonly NewUpdate[],
  schemaVersion: number,
): Promise<string[]> {
  return db.transaction().execute(async (trx) => {
    const rows = await trx
      .insertInto('page_updates')
      .values(
        updates.map(({ authorId, update }) => ({
          page_id: pageId,
          author_id: authorId,
          update: Buffer.from(update),
        })),
      )
      .returning('id')
      .execute();
    await trx
      .updateTable('pages')
      .set({ schema_version: schemaVersion })
      .where('id', '=', pageId)
      .where('schema_version', '<', schemaVersion)
      .execute();
    await trx.insertInto('page_changes').values({ page_id: pageId }).execute();
    return rows.map(({ id }) => id);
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
