import { sql } from 'kysely';
import type { Database } from './database';
import { revokeInvitesOfFormerOwners } from './invites';
import type { PageMember } from './page-members';
import { unpublishPages } from './posts';
import type { AccessRole } from './schema';
import { queueTaskPages } from './task-pages';

export interface NewTeam {
  name: string;
  cover: unknown;
  createdBy: string;
}

/** Whoever makes a team is its first owner. */
export async function createTeam(
  db: Database,
  { name, cover, createdBy }: NewTeam,
): Promise<string> {
  return db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto('workspaces')
      .values({ kind: 'team', name, cover: JSON.stringify(cover), created_by: createdBy })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('workspace_members')
      .values({ workspace_id: id, user_id: createdBy, role: 'owner' })
      .execute();
    return id;
  });
}

/** Null if they aren't in the team, or there is no such team. */
export async function getTeamRole(
  db: Database,
  teamId: string,
  userId: string,
): Promise<AccessRole | null> {
  const member = await db
    .selectFrom('workspace_members as m')
    .innerJoin('workspaces as w', 'w.id', 'm.workspace_id')
    .select('m.role')
    .where('w.id', '=', teamId)
    .where('w.kind', '=', 'team')
    .where('w.deleted_at', 'is', null)
    .where('m.user_id', '=', userId)
    .executeTakeFirst();
  return member?.role ?? null;
}

export async function listTeamMembers(db: Database, teamId: string): Promise<PageMember[]> {
  const members = await db
    .selectFrom('workspace_members as m')
    .innerJoin('user as u', 'u.id', 'm.user_id')
    .select(['u.id', 'u.name', 'u.email', 'm.role'])
    .where('m.workspace_id', '=', teamId)
    .orderBy('u.name')
    .orderBy('u.id')
    .execute();
  return members.map((member) => ({ ...member, canChange: true }));
}

/** The members, and guests of single notes in the workspace. All of them may notice a change. */
export async function listPeopleAround(db: Database, workspaceId: string): Promise<string[]> {
  const { rows } = await sql<{ userId: string }>`
    SELECT user_id AS "userId" FROM workspace_members WHERE workspace_id = ${workspaceId}
    UNION
    SELECT m.user_id FROM page_members m
    JOIN pages p ON p.id = m.page_id WHERE p.workspace_id = ${workspaceId}
  `.execute(db);
  return rows.map(({ userId }) => userId);
}

export async function renameTeam(db: Database, teamId: string, name: string): Promise<void> {
  await db.updateTable('workspaces').set({ name }).where('id', '=', teamId).execute();
}

/** Nobody can open the team's notes and posts from now on. The rows stay. */
export async function deleteTeam(db: Database, teamId: string): Promise<void> {
  await db.transaction().execute(async (trx) => {
    await trx
      .updateTable('workspaces')
      .set({ deleted_at: sql<Date>`now()` })
      .where('id', '=', teamId)
      .execute();
    const pages = await trx
      .selectFrom('pages')
      .select('id')
      .where('workspace_id', '=', teamId)
      .execute();
    await unpublishPages(
      trx,
      pages.map(({ id }) => id),
    );
    await queueTaskPages(trx, teamId);
  });
}

export type MemberChange = 'changed' | 'not-a-member' | 'last-owner';

/** Changes the role of a member, or with null takes them out. A team always has an owner. */
export async function changeTeamMember(
  db: Database,
  teamId: string,
  userId: string,
  role: AccessRole | null,
): Promise<MemberChange> {
  return db.transaction().execute(async (trx) => {
    // Two owners who leave at the same moment must not both see the other one.
    await sql`SELECT 1 FROM workspaces WHERE id = ${teamId} FOR UPDATE`.execute(trx);
    const members = await trx
      .selectFrom('workspace_members')
      .select(['user_id', 'role'])
      .where('workspace_id', '=', teamId)
      .execute();
    if (!members.some(({ user_id }) => user_id === userId)) return 'not-a-member';
    const hasOtherOwner = members.some((one) => one.role === 'owner' && one.user_id !== userId);
    if (role !== 'owner' && !hasOtherOwner) return 'last-owner';

    if (role === null) {
      await trx
        .deleteFrom('workspace_members')
        .where('workspace_id', '=', teamId)
        .where('user_id', '=', userId)
        .execute();
    } else {
      await trx
        .updateTable('workspace_members')
        .set({ role, updated_at: new Date() })
        .where('workspace_id', '=', teamId)
        .where('user_id', '=', userId)
        .execute();
    }
    await revokeInvitesOfFormerOwners(trx, teamId);
    await queueTaskPages(trx, teamId);
    return 'changed';
  });
}
