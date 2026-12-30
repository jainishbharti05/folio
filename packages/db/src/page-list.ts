import { sql } from 'kysely';
import type { Database } from './database';
import type { PostRow } from './posts';
import type { AccessRole, PageKind } from './schema';

/** Someone who can open a page. */
export interface PersonWithRole {
  id: string;
  name: string;
  role: AccessRole;
}

export interface PageRow {
  id: string;
  workspaceId: string;
  parentId: string | null;
  sortKey: string;
  kind: PageKind;
  title: string;
  preview: string;
  cover: unknown;
  schemaVersion: number;
  role: AccessRole;
  /** By this person. Nobody else sees it. */
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** Changes with every stored edit and every compaction. Equal tags mean nothing new. */
  headTag: string;
  /**
   * The people this one page is shared with. In a personal workspace its owner is among them, in
   * a team its members are not.
   */
  people: PersonWithRole[];
  /** Null if nobody started to publish it, or this person isn't an owner. */
  post: PostRow | null;
}

/** Every page this person can open, from their workspaces and shared with them directly. */
export async function listPages(db: Database, userId: string): Promise<PageRow[]> {
  const result = await sql<Omit<PageRow, 'post'> & StoredPost>`
    WITH reachable AS (
      SELECT p.id FROM pages p
      JOIN workspace_members m ON m.workspace_id = p.workspace_id AND m.user_id = ${userId}
      UNION
      SELECT page_id FROM page_members WHERE user_id = ${userId}
    )
    SELECT
      p.id, p.workspace_id AS "workspaceId", p.parent_id AS "parentId", p.sort_key AS "sortKey",
      p.kind, p.title, p.preview, p.cover, p.schema_version AS "schemaVersion",
      access.role, p.created_at AS "createdAt", p.updated_at AS "updatedAt",
      EXISTS (
        SELECT 1 FROM page_pins WHERE page_id = p.id AND user_id = ${userId}
      ) AS "isPinned",
      concat_ws('-', coalesce(s.generation, 0), u.count, u.last) AS "headTag",
      coalesce(shared.people, '[]') AS people,
      post.public_id AS "publicId", post.slug, revision.created_at AS "publishedAt",
      post.first_published_at IS NULL AS "isDraft",
      coalesce(s.merged_updates, 0) + u.count > revision.edit_count AS "hasNewerChanges"
    FROM reachable
    JOIN pages p ON p.id = reachable.id
    CROSS JOIN LATERAL (SELECT effective_role(p.id, ${userId}) AS role) access
    CROSS JOIN LATERAL (
      SELECT count(*) AS count, coalesce(max(id), 0) AS last
      FROM page_updates WHERE page_id = p.id
    ) u
    LEFT JOIN page_snapshots s ON s.page_id = p.id
    LEFT JOIN posts post ON post.page_id = p.id AND access.role = 'owner'
    LEFT JOIN post_revisions revision ON revision.id = post.current_revision_id
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(
        jsonb_build_object('id', person.id, 'name', person.name, 'role', effective_role(p.id, person.id))
        ORDER BY person.name, person.id
      ) AS people
      FROM (
        SELECT user_id FROM page_members WHERE page_id = p.id
        UNION
        SELECT w.created_by FROM workspaces w
        WHERE w.id = p.workspace_id AND w.kind = 'personal'
          AND EXISTS (SELECT 1 FROM page_members WHERE page_id = p.id)
      ) member
      JOIN "user" person ON person.id = member.user_id
    ) shared
    WHERE access.role IS NOT NULL
    ORDER BY p.sort_key, p.id
  `.execute(db);
  return result.rows.map(
    ({ publicId, slug, publishedAt, isDraft, hasNewerChanges, ...page }): PageRow => ({
      ...page,
      post:
        publicId === null || slug === null
          ? null
          : {
              publicId,
              slug,
              status: isDraft ? 'draft' : publishedAt ? 'published' : 'unpublished',
              publishedAt,
              hasNewerChanges: hasNewerChanges ?? false,
            },
    }),
  );
}

/** Null where there is no post, or no version of it that readers get. */
interface StoredPost {
  publicId: string | null;
  slug: string | null;
  publishedAt: Date | null;
  isDraft: boolean;
  hasNewerChanges: boolean | null;
}

/** Everyone who has the page in their list, to tell them that it changed. */
export async function listPeopleWithAccess(db: Database, pageId: string): Promise<string[]> {
  const result = await sql<{ userId: string }>`
    SELECT m.user_id AS "userId" FROM pages p
    JOIN workspace_members m ON m.workspace_id = p.workspace_id
    WHERE p.id = ${pageId}
    UNION
    SELECT user_id FROM page_members WHERE page_id = ${pageId}
  `.execute(db);
  return result.rows.map((row) => row.userId);
}
