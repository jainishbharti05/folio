import { sql } from 'kysely';
import type { Database } from './database';
import type { AccessRole } from './schema';
import { queueTaskPages } from './task-pages';

/** What an invite lets people into: one page, or a whole team. */
export interface InviteTarget {
  type: 'page' | 'team';
  id: string;
}

export type InviteRole = Exclude<AccessRole, 'owner'>;

export interface NewInvite {
  target: InviteTarget;
  role: InviteRole;
  createdBy: string;
  /** Whoever has the token can join, so only its hash is stored. */
  tokenHash: Buffer;
  validForDays: number;
}

export interface Invite {
  id: string;
  role: InviteRole;
  expiresAt: Date;
}

/** What someone sees before they accept. */
export interface InviteOffer {
  target: InviteTarget;
  name: string;
  cover: unknown;
  role: InviteRole;
  invitedBy: string;
  /** False once it has expired or was revoked, or what it is for was deleted. */
  isOpen: boolean;
}

const COLUMN = { page: 'page_id', team: 'workspace_id' } as const;

export async function createInvite(db: Database, invite: NewInvite): Promise<Invite> {
  const { target, role, createdBy, tokenHash, validForDays } = invite;
  const row = await db
    .insertInto('invites')
    .values({
      [COLUMN[target.type]]: target.id,
      role,
      created_by: createdBy,
      token_hash: tokenHash,
      expires_at: sql<Date>`now() + make_interval(days => ${validForDays})`,
    })
    .returning(['id', 'expires_at'])
    .executeTakeFirstOrThrow();
  return { id: row.id, role, expiresAt: row.expires_at };
}

/** The links that still work, newest first. */
export async function listInvites(db: Database, { type, id }: InviteTarget): Promise<Invite[]> {
  const rows = await db
    .selectFrom('invites')
    .select(['id', 'role', 'expires_at'])
    .where(COLUMN[type], '=', id)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', sql<Date>`now()`)
    .orderBy('created_at', 'desc')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    role: row.role as InviteRole,
    expiresAt: row.expires_at,
  }));
}

/** Null if there is no such invite. */
export async function findInviteTarget(db: Database, inviteId: string) {
  const row = await db
    .selectFrom('invites')
    .select(['page_id', 'workspace_id'])
    .where('id', '=', inviteId)
    .executeTakeFirst();
  return row ? toTarget(row) : null;
}

/** People who joined with it stay. */
export async function revokeInvite(db: Database, inviteId: string): Promise<void> {
  await db
    .updateTable('invites')
    .set({ revoked_at: sql<Date>`now()` })
    .where('id', '=', inviteId)
    .where('revoked_at', 'is', null)
    .execute();
}

/**
 * Ends the links to a workspace and to its pages that were made by people who aren't owners any
 * more. They must not go on inviting people with old links.
 */
export async function revokeInvitesOfFormerOwners(
  db: Database,
  workspaceId: string,
): Promise<void> {
  await sql`
    UPDATE invites i SET revoked_at = now()
    WHERE revoked_at IS NULL AND (
      (i.workspace_id = ${workspaceId} AND NOT EXISTS (
        SELECT 1 FROM workspace_members m
        WHERE m.workspace_id = i.workspace_id AND m.user_id = i.created_by AND m.role = 'owner'
      ))
      OR (
        i.page_id IN (SELECT id FROM pages WHERE workspace_id = ${workspaceId})
        AND effective_role(i.page_id, i.created_by) IS DISTINCT FROM 'owner'
      )
    )
  `.execute(db);
}

/** Null if nobody ever made such a link. */
export async function findInvite(db: Database, tokenHash: Buffer): Promise<InviteOffer | null> {
  const row = await db
    .selectFrom('invites as i')
    .innerJoin('user as u', 'u.id', 'i.created_by')
    .leftJoin('pages as p', 'p.id', 'i.page_id')
    .innerJoin('workspaces as w', (join) =>
      join.on((eb) => eb('w.id', '=', eb.fn.coalesce('i.workspace_id', 'p.workspace_id'))),
    )
    .select(['i.page_id', 'i.workspace_id', 'i.role', 'u.name as invited_by'])
    .select(['p.title', 'p.cover as page_cover', 'w.name', 'w.cover as team_cover'])
    .select(
      sql<boolean>`i.revoked_at IS NULL AND i.expires_at > now()
        AND w.deleted_at IS NULL AND p.deleted_at IS NULL`.as('is_open'),
    )
    .where('i.token_hash', '=', tokenHash)
    .executeTakeFirst();
  if (!row) return null;
  const target = toTarget(row);
  return {
    target,
    name: target.type === 'page' ? (row.title ?? '') : row.name,
    cover: target.type === 'page' ? row.page_cover : row.team_cover,
    role: row.role as InviteRole,
    invitedBy: row.invited_by,
    isOpen: row.is_open,
  };
}

/**
 * Lets this person in for good. Someone who has this role already, or a stronger one, keeps it.
 * Null if the invite can't be used any more.
 */
export async function acceptInvite(
  db: Database,
  tokenHash: Buffer,
  userId: string,
): Promise<InviteTarget | null> {
  return db.transaction().execute(async (trx) => {
    // Revoking waits until this is done, so nobody gets in after it.
    await sql`SELECT 1 FROM invites WHERE token_hash = ${tokenHash} FOR SHARE`.execute(trx);
    const invite = await findInvite(trx, tokenHash);
    if (!invite?.isOpen) return null;
    const { target } = invite;
    if (target.type === 'page') {
      await sql`
        INSERT INTO page_members (page_id, user_id, role, invite_id)
        SELECT page_id, ${userId}, role, id FROM invites
        WHERE token_hash = ${tokenHash}
          AND coalesce(effective_role(page_id, ${userId}) < role, true)
        ON CONFLICT (page_id, user_id) DO UPDATE
          SET role = excluded.role, invite_id = excluded.invite_id, updated_at = now()
      `.execute(trx);
      await trx.insertInto('page_changes').values({ page_id: target.id }).execute();
    } else {
      await sql`
        INSERT INTO workspace_members AS m (workspace_id, user_id, role, invite_id)
        SELECT workspace_id, ${userId}, role, id FROM invites WHERE token_hash = ${tokenHash}
        ON CONFLICT (workspace_id, user_id) DO UPDATE
          SET role = excluded.role, invite_id = excluded.invite_id, updated_at = now()
          WHERE m.role < excluded.role
      `.execute(trx);
      await queueTaskPages(trx, target.id);
    }
    return target;
  });
}

function toTarget(row: { page_id: string | null; workspace_id: string | null }): InviteTarget {
  const id = row.page_id ?? row.workspace_id;
  if (id === null) throw new Error('Every invite is for a page or a team.');
  return { type: row.page_id === null ? 'team' : 'page', id };
}
