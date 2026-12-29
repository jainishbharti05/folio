import type { Database } from './database';

export interface NewSubscription {
  endpoint: string;
  p256dh: string;
  auth: string;
  label: string;
}

export interface Subscription extends NewSubscription {
  id: string;
  lastSuccessAt: Date | null;
}

/** A browser has one address. If someone else signs in there, it becomes theirs. */
export async function saveSubscription(
  db: Database,
  userId: string,
  { endpoint, p256dh, auth, label }: NewSubscription,
): Promise<string> {
  const values = { user_id: userId, p256dh, auth, device_label: label };
  const { id } = await db
    .insertInto('push_subscriptions')
    .values({ endpoint, ...values })
    .onConflict((conflict) => conflict.column('endpoint').doUpdateSet(values))
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

/** Oldest first. */
export async function listSubscriptions(db: Database, userId: string): Promise<Subscription[]> {
  return db
    .selectFrom('push_subscriptions')
    .select([
      'id',
      'endpoint',
      'p256dh',
      'auth',
      'device_label as label',
      'last_success_at as lastSuccessAt',
    ])
    .where('user_id', '=', userId)
    .orderBy('created_at')
    .execute();
}

/** Does nothing if it is not theirs. */
export async function removeSubscription(db: Database, userId: string, id: string): Promise<void> {
  await db
    .deleteFrom('push_subscriptions')
    .where('id', '=', id)
    .where('user_id', '=', userId)
    .execute();
}
