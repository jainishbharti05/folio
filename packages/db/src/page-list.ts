import { sql } from 'kysely';
import type { Database } from './database';
import type { AccessRole, PageKind } from './schema';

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
  createdAt: Date;
  updatedAt: Date;
  /** Changes with every stored edit and every compaction. Equal tags mean nothing new. */
  headTag: string;
}

/** Every page this person can open, from their workspaces and shared with them directly. */
export async function listPages(db: Database, userId: string): Promise<PageRow[]> {
  const result = await sql<PageRow>`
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
      concat_ws('-', coalesce(s.generation, 0), u.count, u.last) AS "headTag"
    FROM reachable
    JOIN pages p ON p.id = reachable.id
    CROSS JOIN LATERAL (SELECT effective_role(p.id, ${userId}) AS role) access
    CROSS JOIN LATERAL (
      SELECT count(*) AS count, coalesce(max(id), 0) AS last
      FROM page_updates WHERE page_id = p.id
    ) u
    LEFT JOIN page_snapshots s ON s.page_id = p.id
    WHERE access.role IS NOT NULL
    ORDER BY p.sort_key, p.id
  `.execute(db);
  return result.rows;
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
