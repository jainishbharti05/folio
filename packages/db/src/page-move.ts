import { sql } from 'kysely';
import type { Database } from './database';
import { revokeInvitesOfFormerOwners } from './invites';
import { lockTrees } from './page-commands';
import { queueTaskPages } from './task-pages';

export interface WorkspaceMove {
  pageId: string;
  workspaceId: string;
  sortKey: string;
}

/**
 * Moves a page and everything inside it to the top level of another workspace. This changes who
 * can read them, so it takes an owner of the workspace they leave, who can also write in the one
 * they go to. The people that a page is shared with directly keep it. False if it isn't allowed.
 */
export async function movePageToWorkspace(
  db: Database,
  userId: string,
  { pageId, workspaceId, sortKey }: WorkspaceMove,
): Promise<boolean> {
  return db.transaction().execute(async (trx) => {
    const page = await trx
      .selectFrom('pages')
      .select('workspace_id')
      .where('id', '=', pageId)
      .where('kind', '<>', 'tasks')
      .where('deleted_at', 'is', null)
      .executeTakeFirst();
    if (!page) return false;
    const from = page.workspace_id;
    await lockTrees(trx, [from, workspaceId]);

    const allowed = await sql`
      SELECT 1 FROM workspace_members a
      JOIN workspaces wa ON wa.id = a.workspace_id AND wa.deleted_at IS NULL
      JOIN workspace_members b ON b.user_id = a.user_id AND b.workspace_id = ${workspaceId}
      JOIN workspaces wb ON wb.id = b.workspace_id AND wb.deleted_at IS NULL
      JOIN pages p ON p.id = ${pageId} AND p.workspace_id = a.workspace_id
      WHERE a.user_id = ${userId} AND a.workspace_id = ${from}
        AND a.role = 'owner' AND b.role >= 'editor'
    `.execute(trx);
    if (allowed.rows.length === 0) return false;
    if (from === workspaceId) return true;

    await sql`
      WITH RECURSIVE inside AS (
        SELECT id FROM pages WHERE id = ${pageId}
        UNION
        SELECT p.id FROM pages p JOIN inside ON p.parent_id = inside.id
      )
      UPDATE pages SET
        workspace_id = ${workspaceId},
        parent_id = CASE WHEN id = ${pageId} THEN NULL ELSE parent_id END,
        sort_key = CASE WHEN id = ${pageId} THEN ${sortKey} ELSE sort_key END
      WHERE id IN (SELECT id FROM inside)
    `.execute(trx);
    await revokeInvitesOfFormerOwners(trx, workspaceId);
    await queueTaskPages(trx, workspaceId);
    return true;
  });
}
