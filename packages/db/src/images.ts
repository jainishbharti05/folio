import { sql } from 'kysely';
import type { Database } from './database';

export interface NewImage {
  pageId: string;
  id: string;
  uploadedBy: string;
  sha256: Buffer;
  width: number;
  height: number;
  /** Of all sizes that are kept, together. */
  byteSize: number;
}

/** The checksum of the uploaded file. Null if the page has no such image. */
export async function findImage(db: Database, pageId: string, id: string): Promise<Buffer | null> {
  const row = await db
    .selectFrom('images')
    .select('sha256')
    .where('page_id', '=', pageId)
    .where('id', '=', id)
    .executeTakeFirst();
  return row?.sha256 ?? null;
}

/** The ids of the images of a page that are uploaded. */
export async function listStoredImages(db: Database, pageId: string): Promise<Set<string>> {
  const rows = await db.selectFrom('images').select('id').where('page_id', '=', pageId).execute();
  return new Set(rows.map(({ id }) => id));
}

/**
 * Call it once the files are stored. The row counts as unused until the worker finds the image
 * in the document. The page is queued for that, because its block may be older than the upload.
 */
export async function saveImage(db: Database, image: NewImage): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('images')
      .values({
        page_id: image.pageId,
        id: image.id,
        uploaded_by: image.uploadedBy,
        sha256: image.sha256,
        width: image.width,
        height: image.height,
        byte_size: image.byteSize,
      })
      .onConflict((conflict) => conflict.columns(['page_id', 'id']).doNothing())
      .execute();
    await trx.insertInto('page_changes').values({ page_id: image.pageId }).execute();
  });
}

/** Notes which images a page uses now, and since when it no longer uses the others. */
export async function markUsedImages(
  db: Database,
  pageId: string,
  usedIds: readonly string[],
): Promise<void> {
  await sql`
    UPDATE images
    SET unreferenced_since = CASE WHEN id = ANY(${usedIds}::uuid[]) THEN NULL ELSE now() END
    WHERE page_id = ${pageId}
      AND (id = ANY(${usedIds}::uuid[])) = (unreferenced_since IS NOT NULL)
  `.execute(db);
}

export interface ImageKey {
  pageId: string;
  id: string;
}

export async function listUnusedImages(
  db: Database,
  unusedDays: number,
  limit: number,
): Promise<ImageKey[]> {
  const { rows } = await sql<ImageKey>`
    SELECT page_id AS "pageId", id FROM images
    WHERE unreferenced_since < now() - make_interval(days => ${unusedDays})
    ORDER BY unreferenced_since
    LIMIT ${limit}
  `.execute(db);
  return rows;
}

/**
 * Deletes the row, unless the image is in use again. If deleting the files fails, the row
 * stays, and the next run tries again.
 */
export async function deleteUnusedImage(
  db: Database,
  { pageId, id }: ImageKey,
  unusedDays: number,
  deleteFiles: () => Promise<void>,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    const { numAffectedRows } = await sql`
      DELETE FROM images
      WHERE page_id = ${pageId} AND id = ${id}
        AND unreferenced_since < now() - make_interval(days => ${unusedDays})
    `.execute(trx);
    if (numAffectedRows !== 1n) return false;
    await deleteFiles();
    return true;
  });
}
