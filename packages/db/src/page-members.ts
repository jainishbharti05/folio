import { sql } from 'kysely';
import type { Database } from './database';
import { revokeInvitesOfFormerOwners } from './invites';
import type { AccessRole } from './schema';

export interface PageMember {
  id: string;
  name: string;
  email: string;
  role: AccessRole;
  /** False for the owner of the workspace, whose role on the page doesn't come from the page. */
  canChange: boolean;
}

/**
 * The people this one page is shared with, and in a personal workspace its owner. In a team, its
 * members are not listed.
 */
export async function listPageMembers(db: Database, pageId: string): Promise<PageMember[]> {
  const { rows } = await sql<PageMember>`
    SELECT u.id, u.name, u.email, m.role, true AS "canChange"
    FROM page_members m JOIN "user" u ON u.id = m.user_id
    WHERE m.page_id = ${pageId}
    UNION ALL
    SELECT u.id, u.name, u.email, 'owner', false
    FROM pages p
    JOIN workspaces w ON w.id = p.workspace_id AND w.kind = 'personal'
    JOIN "user" u ON u.id = w.created_by
    WHERE p.id = ${pageId}
    ORDER BY "canChange", name, id
  `.execute(db);
  return rows;
}

/** Gives one person a role on one page, or changes the role they have. */
export async function setPageRole(
  db: Database,
  pageId: string,
  userId: string,
  role: AccessRole,
): Promise<void> {
  await db
    .insertInto('page_members')
    .values({ page_id: pageId, user_id: userId, role })
    .onConflict((conflict) => conflict.columns(['page_id', 'user_id']).doUpdateSet({ role }))
    .execute();
}

/**
 * Changes the role of someone the page is shared with, or with null stops sharing it with them.
 * False if it isn't shared with them.
 */
export async function changePageMember(
  db: Database,
  pageId: string,
  userId: string,
  role: AccessRole | null,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    const { rows } = await (
      role === null
        ? sql`
          DELETE FROM page_members WHERE page_id = ${pageId} AND user_id = ${userId}
          RETURNING user_id
        `
        : sql`
          UPDATE page_members SET role = ${role}, updated_at = now()
          WHERE page_id = ${pageId} AND user_id = ${userId}
          RETURNING user_id
        `
    ).execute(trx);
    if (rows.length === 0) return false;
    const { workspace_id } = await trx
      .selectFrom('pages')
      .select('workspace_id')
      .where('id', '=', pageId)
      .executeTakeFirstOrThrow();
    await revokeInvitesOfFormerOwners(trx, workspace_id);
    // Tasks that are assigned to this person may now have a reminder, or may no longer have one.
    await trx.insertInto('page_changes').values({ page_id: pageId }).execute();
    return true;
  });
}
