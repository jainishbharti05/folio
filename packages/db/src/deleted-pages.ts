import { sql } from 'kysely';
import type { Database } from './database';
import { listStoredImages } from './images';
import { lockTrees } from './page-commands';
import type { PageKind } from './schema';

/** A page that was deleted itself, not only along with one around it. */
export interface DeletedPageRow {
  id: string;
  workspaceId: string;
  kind: PageKind;
  title: string;
  cover: unknown;
  deletedAt: Date;
  /** How many pages inside it were deleted with it, and come back with it. */
  pagesInside: number;
}

/** What this person may restore: they need to be able to write in the workspace. */
export async function listDeletedPages(
  db: Database,
  userId: string,
  keptDays: number,
): Promise<DeletedPageRow[]> {
  const { rows } = await sql<DeletedPageRow>`
    SELECT
      p.id, p.workspace_id AS "workspaceId", p.kind, p.title, p.cover, p.deleted_at AS "deletedAt",
      (
        SELECT count(*)::int FROM pages inside
        WHERE inside.deleted_with = p.id AND inside.id <> p.id
      ) AS "pagesInside"
    FROM pages p
    JOIN workspaces w ON w.id = p.workspace_id AND w.deleted_at IS NULL
    JOIN workspace_members m
      ON m.workspace_id = w.id AND m.user_id = ${userId} AND m.role >= 'editor'
    WHERE p.deleted_with = p.id
      AND p.deleted_at > now() - make_interval(days => ${keptDays})
    ORDER BY p.deleted_at DESC, p.id
  `.execute(db);
  return rows;
}

export interface ExpiredPage {
  id: string;
  workspaceId: string;
}

/** Pages that were deleted longer ago than they are kept, the oldest first. */
export async function listExpiredPages(
  db: Database,
  keptDays: number,
  limit: number,
): Promise<ExpiredPage[]> {
  const { rows } = await sql<ExpiredPage>`
    SELECT id, workspace_id AS "workspaceId" FROM pages
    WHERE deleted_with = id AND deleted_at <= now() - make_interval(days => ${keptDays})
    ORDER BY deleted_at, id
    LIMIT ${limit}
  `.execute(db);
  return rows;
}

/**
 * Deletes the page for good, with everything that was deleted along with it. False if someone
 * restored it meanwhile. If deleting the files fails, the pages stay, and the next run tries again.
 */
export async function deleteExpiredPage(
  db: Database,
  { id, workspaceId }: ExpiredPage,
  keptDays: number,
  deleteImage: (key: { pageId: string; id: string }) => Promise<void>,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    await lockTrees(trx, [workspaceId]);
    const { rows } = await sql<{ id: string }>`
      SELECT id FROM pages
      WHERE deleted_with = ${id} AND workspace_id = ${workspaceId}
        AND deleted_at <= now() - make_interval(days => ${keptDays})
      FOR UPDATE
    `.execute(trx);
    if (rows.length === 0) return false;
    const pageIds = rows.map((row) => row.id);
    for (const pageId of pageIds) {
      for (const imageId of await listStoredImages(trx, pageId)) {
        await deleteImage({ pageId, id: imageId });
      }
    }
    // A page inside that was deleted on its own has its own time.
    await sql`
      UPDATE pages SET parent_id = NULL
      WHERE parent_id = ANY(${pageIds}::uuid[]) AND id <> ALL(${pageIds}::uuid[])
    `.execute(trx);
    await sql`DELETE FROM pages WHERE id = ANY(${pageIds}::uuid[])`.execute(trx);
    return true;
  });
}
