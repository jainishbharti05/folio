import type { Database } from './database';
import type { AccessRole, WorkspaceKind } from './schema';

export interface WorkspaceSummary {
  id: string;
  kind: WorkspaceKind;
  name: string;
  role: AccessRole;
}

const PERSONAL_WORKSPACE_NAME = 'My notes';

/**
 * Gives the person their personal workspace if they do not have one yet.
 * Safe to call at the same time from two devices: a unique index allows only one.
 */
export async function ensurePersonalWorkspace(db: Database, userId: string): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const created = await trx
      .insertInto('workspaces')
      .values({ kind: 'personal', name: PERSONAL_WORKSPACE_NAME, created_by: userId })
      .onConflict((conflict) =>
        conflict.column('created_by').where('kind', '=', 'personal').doNothing(),
      )
      .returning('id')
      .executeTakeFirst();
    if (!created) return;

    await trx
      .insertInto('workspace_members')
      .values({ workspace_id: created.id, user_id: userId, role: 'owner' })
      .execute();
  });
}

/** The personal workspace first, then teams by name. */
export async function listWorkspaces(db: Database, userId: string): Promise<WorkspaceSummary[]> {
  return db
    .selectFrom('workspaces as w')
    .innerJoin('workspace_members as m', 'm.workspace_id', 'w.id')
    .select(['w.id', 'w.kind', 'w.name', 'm.role'])
    .where('m.user_id', '=', userId)
    .where('w.deleted_at', 'is', null)
    .orderBy('w.kind')
    .orderBy('w.name')
    .execute();
}
