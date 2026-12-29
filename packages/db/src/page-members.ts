import type { Database } from './database';
import type { AccessRole } from './schema';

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
