import { sql } from 'kysely';
import type { Database } from './database';
import type { PersonWithRole } from './page-list';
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

export interface WorkspaceRow extends WorkspaceSummary {
  cover: unknown;
  /** The members, by name. */
  people: PersonWithRole[];
}

/** The same with the members, for the lists on the device. */
export async function listWorkspacesWithPeople(
  db: Database,
  userId: string,
): Promise<WorkspaceRow[]> {
  const { rows } = await sql<WorkspaceRow>`
    SELECT w.id, w.kind, w.name, w.cover, mine.role, (
      SELECT jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'role', m.role)
        ORDER BY u.name, u.id)
      FROM workspace_members m JOIN "user" u ON u.id = m.user_id
      WHERE m.workspace_id = w.id
    ) AS people
    FROM workspaces w
    JOIN workspace_members mine ON mine.workspace_id = w.id AND mine.user_id = ${userId}
    WHERE w.deleted_at IS NULL
    ORDER BY w.kind, w.name, w.id
  `.execute(db);
  return rows;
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
