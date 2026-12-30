import { sql } from 'kysely';
import type { Database } from './database';

export interface KnownPerson {
  name: string;
  email: string;
}

/** One letter would list a good part of everybody. */
const FEWEST_LETTERS = 2;

/**
 * People with an account whose name or address has this text in it. First those this person shares
 * with already: people in the teams they own, and guests of the notes in their workspaces. After
 * them everyone else, once there are two letters. The part after the @ doesn't count for them,
 * because "gmail" would find most people.
 */
export async function searchPeople(
  db: Database,
  userId: string,
  query: string,
  limit: number,
): Promise<KnownPerson[]> {
  const { rows } = await sql<KnownPerson>`
    WITH mine AS (
      SELECT w.id FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id
      WHERE m.user_id = ${userId} AND m.role = 'owner' AND w.deleted_at IS NULL
    ), known AS (
      SELECT user_id FROM workspace_members WHERE workspace_id IN (SELECT id FROM mine)
      UNION
      SELECT g.user_id FROM page_members g JOIN pages p ON p.id = g.page_id
      WHERE p.workspace_id IN (SELECT id FROM mine)
    ), people AS (
      SELECT name, lower(email) AS email, "emailVerified" AS verified,
        id IN (SELECT user_id FROM known) AS is_known
      FROM "user" WHERE id <> ${userId}
    )
    SELECT name, email FROM people
    WHERE CASE WHEN is_known
      THEN position(lower(${query}) IN lower(name) || ' ' || email) > 0
      ELSE verified AND length(${query}) >= ${FEWEST_LETTERS}::int AND (
        position(lower(${query}) IN lower(name) || ' ' || split_part(email, '@', 1)) > 0
        OR starts_with(email, lower(${query}))
      )
    END
    ORDER BY is_known DESC, name, email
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
