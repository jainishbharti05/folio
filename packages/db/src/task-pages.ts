import { sql } from 'kysely';
import type { Database } from './database';

/** Who may change a page decides whose reminders are sent, so its tasks are looked at again. */
export async function queueTaskPages(trx: Database, workspaceId: string): Promise<void> {
  await sql`
    INSERT INTO page_changes (page_id)
    SELECT DISTINCT t.page_id FROM tasks t
    JOIN pages p ON p.id = t.page_id WHERE p.workspace_id = ${workspaceId}
  `.execute(trx);
}
