import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import type { Database } from './database';

export type PostStatus = 'draft' | 'published' | 'unpublished';

/** The post of a page, for its owners. */
export interface PostRow {
  publicId: string;
  slug: string;
  status: PostStatus;
  publishedAt: Date | null;
  /** The page was edited since. */
  hasNewerChanges: boolean;
}

export interface PostSource {
  /** Yjs updates that together make the document. */
  updates: Uint8Array[];
  /** How many edits the page had at that moment. */
  editCount: string;
}

const PUBLIC_ID_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';
const PUBLIC_ID_LENGTH = 10;

/** Someone may still be reading the earlier version, whose images load while they scroll. */
const KEPT_AFTER_REPLACING = '1 hour';
/** Files that were stored for a version that never went out. */
const KEPT_UNFINISHED = '1 hour';

/** One statement, so the edits and their number belong together. */
export async function readPostSource(db: Database, pageId: string): Promise<PostSource> {
  const { rows } = await sql<{ update: Buffer; edits: string }>`
    SELECT state AS update, 0 AS id, merged_updates AS edits
    FROM page_snapshots WHERE page_id = ${pageId}
    UNION ALL
    SELECT update, id, 1 FROM page_updates WHERE page_id = ${pageId}
    ORDER BY id
  `.execute(db);
  const editCount = rows.reduce((sum, { edits }) => sum + BigInt(edits), 0n);
  return { updates: rows.map(({ update }) => update), editCount: String(editCount) };
}

/** Null if nobody started to publish the page. */
export async function findPost(
  db: Database,
  pageId: string,
): Promise<{ publicId: string; slug: string; firstPublishedAt: Date | null } | null> {
  const post = await db
    .selectFrom('posts')
    .select(['public_id as publicId', 'slug', 'first_published_at as firstPublishedAt'])
    .where('page_id', '=', pageId)
    .executeTakeFirst();
  return post ?? null;
}

/** Gives the page an address that stays its own. A post that is there already stays as it is. */
export async function startPost(
  db: Database,
  pageId: string,
  slug: string,
): Promise<{ id: string; publicId: string; firstPublishedAt: Date | null }> {
  const publicId = Array.from(
    { length: PUBLIC_ID_LENGTH },
    () => PUBLIC_ID_LETTERS[randomInt(PUBLIC_ID_LETTERS.length)],
  ).join('');
  await db
    .insertInto('posts')
    .values({ page_id: pageId, public_id: publicId, slug })
    .onConflict((conflict) => conflict.column('page_id').doNothing())
    .execute();
  return db
    .selectFrom('posts')
    .select(['id', 'public_id as publicId', 'first_published_at as firstPublishedAt'])
    .where('page_id', '=', pageId)
    .executeTakeFirstOrThrow();
}

export interface NewRevision {
  id: string;
  postId: string;
  publishedBy: string;
  editCount: string;
  files: string[];
}

/** Call it before the files are stored. The worker deletes them if the version never goes out. */
export async function addRevision(db: Database, revision: NewRevision): Promise<void> {
  await db
    .insertInto('post_revisions')
    .values({
      id: revision.id,
      post_id: revision.postId,
      published_by: revision.publishedBy,
      edit_count: revision.editCount,
      files: revision.files,
      delete_after: sql<Date>`now() + ${KEPT_UNFINISHED}::interval`,
    })
    .execute();
}

/**
 * Readers get this version from now on. False if the page was deleted or unpublished meanwhile,
 * or this person no longer owns it.
 */
export async function publishRevision(
  db: Database,
  { postId, revisionId, slug, userId }: Record<'postId' | 'revisionId' | 'slug' | 'userId', string>,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    // Deleting the page changes this row too, so one of the two waits here for the other.
    const post = await trx
      .selectFrom('posts')
      .select(['page_id', 'current_revision_id'])
      .where('id', '=', postId)
      .forUpdate()
      .executeTakeFirst();
    if (!post) return false;
    const { rows } = await sql`
      UPDATE post_revisions SET delete_after = NULL
      WHERE id = ${revisionId} AND post_id = ${postId} AND delete_after > now()
        AND effective_role(${post.page_id}, ${userId}) = 'owner'
      RETURNING id
    `.execute(trx);
    if (rows.length === 0) return false;
    await trx
      .updateTable('posts')
      .set({
        slug,
        current_revision_id: revisionId,
        first_published_at: sql<Date>`coalesce(first_published_at, now())`,
      })
      .where('id', '=', postId)
      .execute();
    if (post.current_revision_id) {
      await trx
        .updateTable('post_revisions')
        .set({ delete_after: sql<Date>`now() + ${KEPT_AFTER_REPLACING}::interval` })
        .where('id', '=', post.current_revision_id)
        .execute();
    }
    return true;
  });
}

/**
 * Nobody can read the posts of these pages from now on, and the worker deletes their files. Also
 * stops one that is being published. Part of deleting a page, so call it in the same transaction.
 */
export async function unpublishPages(trx: Database, pageIds: readonly string[]): Promise<void> {
  const { rows } = await sql<{ id: string }>`
    UPDATE posts SET current_revision_id = NULL
    WHERE page_id = ANY(${pageIds}::uuid[]) RETURNING id
  `.execute(trx);
  if (rows.length === 0) return;
  await sql`
    UPDATE post_revisions SET delete_after = now()
    WHERE post_id = ANY(${rows.map(({ id }) => id)}::uuid[])
      AND (delete_after IS NULL OR delete_after > now())
  `.execute(trx);
}

/** Also forgets a draft, which never had readers. */
export async function unpublishPage(db: Database, pageId: string): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await unpublishPages(trx, [pageId]);
    await trx
      .deleteFrom('posts')
      .where('page_id', '=', pageId)
      .where('first_published_at', 'is', null)
      .execute();
  });
}

export interface PublicPost {
  slug: string;
  /** Null if it was published once and isn't any more. */
  revisionId: string | null;
}

/** What a reader finds at an address. Null if there never was a post. */
export async function findPublicPost(db: Database, publicId: string): Promise<PublicPost | null> {
  const post = await db
    .selectFrom('posts')
    .select(['slug', 'current_revision_id as revisionId'])
    .where('public_id', '=', publicId)
    .where('first_published_at', 'is not', null)
    .executeTakeFirst();
  return post ?? null;
}

/** The address of a page's post while it can be read. */
export async function findPublishedPost(
  db: Database,
  pageId: string,
): Promise<{ slug: string; publicId: string } | null> {
  const post = await db
    .selectFrom('posts')
    .select(['slug', 'public_id as publicId'])
    .where('page_id', '=', pageId)
    .where('current_revision_id', 'is not', null)
    .executeTakeFirst();
  return post ?? null;
}

/** False once the version is unpublished, or was replaced a while ago. */
export async function canReadRevision(
  db: Database,
  publicId: string,
  revisionId: string,
): Promise<boolean> {
  const { rows } = await sql`
    SELECT 1 FROM post_revisions r JOIN posts p ON p.id = r.post_id
    WHERE r.id = ${revisionId} AND p.public_id = ${publicId}
      AND (r.delete_after IS NULL OR r.delete_after > now())
  `.execute(db);
  return rows.length > 0;
}

export async function listExpiredRevisions(db: Database, limit: number): Promise<string[]> {
  const { rows } = await sql<{ id: string }>`
    SELECT id FROM post_revisions WHERE delete_after <= now() ORDER BY delete_after LIMIT ${limit}
  `.execute(db);
  return rows.map(({ id }) => id);
}

/** If deleting the files fails, the row stays, and the next run tries again. */
export async function deleteExpiredRevision(
  db: Database,
  revisionId: string,
  deleteFiles: (files: string[]) => Promise<void>,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    const { rows } = await sql<{ files: string[] }>`
      DELETE FROM post_revisions WHERE id = ${revisionId} AND delete_after <= now() RETURNING files
    `.execute(trx);
    const [revision] = rows;
    if (!revision) return false;
    await deleteFiles(revision.files);
    return true;
  });
}
