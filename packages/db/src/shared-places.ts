import { sql } from 'kysely';
import type { Database } from './database';
import type { AccessRole } from './schema';
import { queueTaskPages } from './task-pages';

/** What people get access to: one page, or a whole team. */
export interface SharedPlace {
  type: 'page' | 'team';
  id: string;
}

/** Nobody becomes an owner in one step. Another owner does that once they are in. */
export type GuestRole = Exclude<AccessRole, 'owner'>;

/**
 * Lets this person in for good. Someone who has this role already, or a stronger one, keeps it,
 * and then the answer is false. Part of something larger, so call it in a transaction.
 */
export async function giveAccess(
  trx: Database,
  { type, id }: SharedPlace,
  userId: string,
  role: GuestRole,
  inviteId: string | null = null,
): Promise<boolean> {
  if (type === 'page') {
    const { rows } = await sql`
      INSERT INTO page_members (page_id, user_id, role)
      SELECT ${id}::uuid, ${userId}, ${role}::access_role
      WHERE coalesce(effective_role(${id}::uuid, ${userId}) < ${role}::access_role, true)
      ON CONFLICT (page_id, user_id) DO UPDATE SET role = excluded.role, updated_at = now()
      RETURNING user_id
    `.execute(trx);
    await trx.insertInto('page_changes').values({ page_id: id }).execute();
    return rows.length > 0;
  }
  const { rows } = await sql`
    INSERT INTO workspace_members AS m (workspace_id, user_id, role, invite_id)
    VALUES (${id}, ${userId}, ${role}, ${inviteId})
    ON CONFLICT (workspace_id, user_id) DO UPDATE
      SET role = excluded.role, invite_id = excluded.invite_id, updated_at = now()
      WHERE m.role < excluded.role
    RETURNING user_id
  `.execute(trx);
  await queueTaskPages(trx, id);
  return rows.length > 0;
}
