import { sql } from 'kysely';
import type { Database } from './database';

export interface KnownPerson {
  name: string;
  email: string;
}

/**
 * People in the teams this person owns, and guests of the notes in their workspaces, whose name
 * or address has this text in it. Only owners see addresses, so nobody else is suggested.
 */
export async function searchKnownPeople(
  db: Database,
  userId: string,
  query: string,
  limit: number,
): Promise<KnownPerson[]> {
  const { rows } = await sql<KnownPerson>`
    WITH mine AS (
      SELECT w.id FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
      WHERE m.user_id = ${userId} AND m.role = 'owner' AND w.deleted_at IS NULL
    )
    SELECT u.name, lower(u.email) AS email FROM "user" u
    WHERE u.id <> ${userId}
      AND u.id IN (
        SELECT user_id FROM workspace_members WHERE workspace_id IN (SELECT id FROM mine)
        UNION
        SELECT g.user_id FROM page_members g JOIN pages p ON p.id = g.page_id
        WHERE p.workspace_id IN (SELECT id FROM mine)
      )
      AND position(lower(${query}) IN lower(u.name || ' ' || u.email)) > 0
    ORDER BY u.name, u.email
    LIMIT ${limit}
  `.execute(db);
  return rows;
}

/** Null if this person never connected a Google account. */
export async function findGoogleAccount(
  db: Database,
  userId: string,
): Promise<{ id: string; scopes: string[] } | null> {
  const account = await db
    .selectFrom('account')
    .select(['id', 'scope'])
    .where('userId', '=', userId)
    .where('providerId', '=', 'google')
    .executeTakeFirst();
  return account ? { id: account.id, scopes: (account.scope ?? '').split(/[\s,]+/) } : null;
}
