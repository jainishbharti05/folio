import { sql } from 'kysely';
import type { Database } from './database';
import { giveAccess, type GuestRole, type SharedPlace } from './shared-places';

/** Someone without an account, who gets access when they sign in with this address. */
export interface AwaitedPerson {
  email: string;
  role: GuestRole;
}

export interface NewPerson extends AwaitedPerson {
  place: SharedPlace;
  invitedBy: string;
}

/** `has-access` means that they can do as much already, for example through the team. */
export type AddedPerson = 'added' | 'has-access' | 'waiting';

const COLUMN = { page: 'page_id', team: 'workspace_id' } as const;

/**
 * Gives access to whoever has this address, now or once they have an account. Only a verified
 * address counts. Otherwise people could sign up with the address of someone else.
 */
export async function addPerson(db: Database, person: NewPerson): Promise<AddedPerson> {
  const { place, role, invitedBy } = person;
  const email = person.email.toLowerCase();
  return db.transaction().execute(async (trx) => {
    const user = await trx
      .selectFrom('user')
      .select('id')
      .where(sql`lower(email)`, '=', email)
      .where('emailVerified', '=', true)
      .executeTakeFirst();
    if (user) {
      await stopWaitingFor(trx, place, email);
      return (await giveAccess(trx, place, user.id, role)) ? 'added' : 'has-access';
    }
    await trx
      .insertInto('awaited_people')
      .values({ email, [COLUMN[place.type]]: place.id, role, invited_by: invitedBy })
      .onConflict((conflict) =>
        conflict.columns(['email', 'page_id', 'workspace_id']).doUpdateSet({ role }),
      )
      .execute();
    return 'waiting';
  });
}

export async function listAwaitedPeople(
  db: Database,
  { type, id }: SharedPlace,
): Promise<AwaitedPerson[]> {
  const rows = await db
    .selectFrom('awaited_people')
    .select(['email', 'role'])
    .where(COLUMN[type], '=', id)
    .orderBy('email')
    .execute();
  return rows.map(({ email, role }) => ({ email, role: role as GuestRole }));
}

export async function stopWaitingFor(
  db: Database,
  { type, id }: SharedPlace,
  email: string,
): Promise<void> {
  await db
    .deleteFrom('awaited_people')
    .where(COLUMN[type], '=', id)
    .where('email', '=', email.toLowerCase())
    .execute();
}

/** Gives someone what was waiting for their address. The answer is where they got in. */
export async function claimAwaitedAccess(db: Database, userId: string): Promise<SharedPlace[]> {
  return db.transaction().execute(async (trx) => {
    const { rows } = await sql<{
      page_id: string | null;
      workspace_id: string | null;
      role: GuestRole;
    }>`
      DELETE FROM awaited_people a USING "user" u
      WHERE u.id = ${userId} AND u."emailVerified" AND a.email = lower(u.email)
      RETURNING a.page_id, a.workspace_id, a.role
    `.execute(trx);
    const places: SharedPlace[] = [];
    for (const { page_id, workspace_id, role } of rows) {
      const place: SharedPlace = page_id
        ? { type: 'page', id: page_id }
        : { type: 'team', id: workspace_id ?? '' };
      if (await giveAccess(trx, place, userId, role)) places.push(place);
    }
    return places;
  });
}
