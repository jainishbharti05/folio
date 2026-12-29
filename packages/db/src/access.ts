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
