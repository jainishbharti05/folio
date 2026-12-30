import { sql } from 'kysely';
import type { Database } from './database';

/** Turns the stored updates of one page into a single one with the same meaning. */
export type MergeUpdates = (updates: Uint8Array[]) => Uint8Array;

export interface CompactionResult {
  mergedUpdates: number;
  bytesBefore: number;
  bytesAfter: number;
}

export interface CompactionPolicy {
  /** A page with this many updates is compacted at once. */
  updates: number;
  /** A quieter page waits until its oldest update is this old and it has `updatesWhenOld`. */
  oldAfterMinutes: number;
  updatesWhenOld: number;
}

/** The pages with the most updates first, so a busy page never waits behind quiet ones. */
export async function listPagesToCompact(
  db: Database,
  { updates, oldAfterMinutes, updatesWhenOld }: CompactionPolicy,
  limit: number,
): Promise<string[]> {
  const result = await sql<{ pageId: string }>`
    SELECT page_id AS "pageId" FROM page_updates
    GROUP BY page_id
    HAVING count(*) >= ${updates}
      OR (count(*) >= ${updatesWhenOld}
          AND min(created_at) < now() - make_interval(mins => ${oldAfterMinutes}))
    ORDER BY count(*) DESC
    LIMIT ${limit}
  `.execute(db);
  return result.rows.map((row) => row.pageId);
}

/**
 * Replaces the updates of a page with one snapshot. People can go on editing meanwhile: an
 * edit that commits after the read keeps its row, because only the rows that were read are
 * deleted. Never by "id up to N": Postgres gives out ids before the commit, so a lower id can
 * appear after a higher one, and that edit would be lost.
 *
 * Null if another worker got here first. If `merge` throws, nothing changes.
 */
export async function compactPage(
  db: Database,
  pageId: string,
  merge: MergeUpdates,
): Promise<CompactionResult | null> {
  return db.transaction().execute(async (trx) => {
    await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`compact:${pageId}`}, 0))`.execute(
      trx,
    );
    const snapshot = await trx
      .selectFrom('page_snapshots')
      .select(['state', 'generation'])
      .where('page_id', '=', pageId)
      .executeTakeFirst();
    const rows = await trx
      .selectFrom('page_updates')
      .select(['id', 'update'])
      .where('page_id', '=', pageId)
      .orderBy('id')
      .execute();
    if (rows.length === 0) return null;

    const stored = [...(snapshot ? [snapshot.state] : []), ...rows.map((row) => row.update)];
    const state = Buffer.from(merge(stored));
    await sql`
      INSERT INTO page_snapshots (page_id, state, generation, merged_updates)
      VALUES (${pageId}, ${state}, 1, ${rows.length})
      ON CONFLICT (page_id) DO UPDATE
      SET state = excluded.state, generation = page_snapshots.generation + 1,
        merged_updates = page_snapshots.merged_updates + excluded.merged_updates,
        compacted_at = now()
    `.execute(trx);
    const ids = rows.map((row) => row.id);
    await sql`DELETE FROM page_updates WHERE id = ANY(${ids}::bigint[])`.execute(trx);
    return {
      mergedUpdates: rows.length,
      bytesBefore: stored.reduce((total, update) => total + update.length, 0),
      bytesAfter: state.length,
    };
  });
}
