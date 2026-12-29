import { sql } from 'kysely';
import type { Database } from './database';
import type { AccessRole } from './schema';

/** What this person may do on this page. Null means no access, or no such page. */
export async function getEffectiveRole(
  db: Database,
  pageId: string,
  userId: string,
): Promise<AccessRole | null> {
  const result = await sql<{ role: AccessRole | null }>`
    SELECT effective_role(${pageId}::uuid, ${userId}) AS role
  `.execute(db);
  return result.rows[0]?.role ?? null;
}

/** The same for several pages at once. Pages without access are missing from the answer. */
export async function getEffectiveRoles(
  db: Database,
  pageIds: readonly string[],
  userId: string,
): Promise<Map<string, AccessRole>> {
  const result = await sql<{ id: string; role: AccessRole }>`
    SELECT id, role
    FROM unnest(${pageIds}::uuid[]) AS id
    CROSS JOIN LATERAL (SELECT effective_role(id, ${userId}) AS role) access
    WHERE role IS NOT NULL
  `.execute(db);
  return new Map(result.rows.map(({ id, role }) => [id, role]));
}
