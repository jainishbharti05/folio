import { sql } from 'kysely';
import type { Database } from './database';
import { giveAccess, type GuestRole } from './shared-places';

export interface NewInvite {
  teamId: string;
  role: GuestRole;
  createdBy: string;
  /** Whoever has the token can join, so only its hash is stored. */
  tokenHash: Buffer;
  validForDays: number;
}

export interface Invite {
  id: string;
  role: GuestRole;
  expiresAt: Date;
}

/** What someone sees before they join the team. */
export interface InviteOffer {
  teamId: string;
  name: string;
  cover: unknown;
  role: GuestRole;
  invitedBy: string;
  /** False once it has expired or was revoked, or the team was deleted. */
  isOpen: boolean;
}

export async function createInvite(db: Database, invite: NewInvite): Promise<Invite> {
  const { teamId, role, createdBy, tokenHash, validForDays } = invite;
  const row = await db
    .insertInto('invites')
    .values({
      workspace_id: teamId,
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
export async function listInvites(db: Database, teamId: string): Promise<Invite[]> {
  const rows = await db
    .selectFrom('invites')
    .select(['id', 'role', 'expires_at'])
    .where('workspace_id', '=', teamId)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', sql<Date>`now()`)
    .orderBy('created_at', 'desc')
    .execute();
  return rows.map((row) => ({
    id: row.id,
    role: row.role as GuestRole,
    expiresAt: row.expires_at,
  }));
}

/** The id of the team it is for. Null if there is no such invite. */
export async function findInvitedTeam(db: Database, inviteId: string): Promise<string | null> {
  const row = await db
    .selectFrom('invites')
    .select('workspace_id')
    .where('id', '=', inviteId)
    .executeTakeFirst();
  return row?.workspace_id ?? null;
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
 * Ends the links to a team that were made by people who aren't owners any more. They must not go
 * on inviting people with old links.
 */
export async function revokeInvitesOfFormerOwners(db: Database, teamId: string): Promise<void> {
  await sql`
    UPDATE invites i SET revoked_at = now()
    WHERE revoked_at IS NULL AND workspace_id = ${teamId} AND NOT EXISTS (
      SELECT 1 FROM workspace_members m
      WHERE m.workspace_id = i.workspace_id AND m.user_id = i.created_by AND m.role = 'owner'
    )
  `.execute(db);
}

/** Null if nobody ever made such a link. */
export async function findInvite(db: Database, tokenHash: Buffer): Promise<InviteOffer | null> {
  const row = await db
    .selectFrom('invites as i')
    .innerJoin('user as u', 'u.id', 'i.created_by')
    .innerJoin('workspaces as w', 'w.id', 'i.workspace_id')
    .select(['w.id as teamId', 'w.name', 'w.cover', 'i.role', 'u.name as invitedBy'])
    .select(
      sql<boolean>`i.revoked_at IS NULL AND i.expires_at > now() AND w.deleted_at IS NULL`.as(
        'isOpen',
      ),
    )
    .where('i.token_hash', '=', tokenHash)
    .executeTakeFirst();
  return row ? { ...row, role: row.role as GuestRole } : null;
}

/** Lets this person into the team. The answer is its id, or null if the invite is over. */
export async function acceptInvite(
  db: Database,
  tokenHash: Buffer,
  userId: string,
): Promise<string | null> {
  return db.transaction().execute(async (trx) => {
    // Revoking waits until this is done, so nobody gets in after it.
    const { rows } = await sql<{ id: string }>`
      SELECT id FROM invites WHERE token_hash = ${tokenHash} FOR SHARE
    `.execute(trx);
    const invite = await findInvite(trx, tokenHash);
    if (!invite?.isOpen || !rows[0]) return null;
    const { teamId, role } = invite;
    await giveAccess(trx, { type: 'team', id: teamId }, userId, role, rows[0].id);
    return teamId;
  });
}
