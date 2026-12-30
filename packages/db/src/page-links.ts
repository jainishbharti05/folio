import { randomBytes } from 'node:crypto';
import type { Database } from './database';

const TOKEN_BYTES = 16;

/** What someone with the address gets to read. */
export interface LinkedPage {
  pageId: string;
  sharedBy: string;
}

/** The token of the address that anyone can read the page at. Null if there is none. */
export async function findPageLink(db: Database, pageId: string): Promise<string | null> {
  const link = await db
    .selectFrom('page_links')
    .select('token')
    .where('page_id', '=', pageId)
    .executeTakeFirst();
  return link?.token ?? null;
}

/** Does nothing if the page has an address. After turning it off, it gets a new one. */
export async function turnOnPageLink(
  db: Database,
  pageId: string,
  createdBy: string,
): Promise<void> {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');
  await db
    .insertInto('page_links')
    .values({ page_id: pageId, token, created_by: createdBy })
    .onConflict((conflict) => conflict.column('page_id').doNothing())
    .execute();
}

/** The address never works again. */
export async function turnOffPageLink(db: Database, pageId: string): Promise<void> {
  await db.deleteFrom('page_links').where('page_id', '=', pageId).execute();
}

/** Null if the link is off, or the page was deleted. */
export async function findLinkedPage(db: Database, token: string): Promise<LinkedPage | null> {
  const page = await db
    .selectFrom('page_links as l')
    .innerJoin('pages as p', 'p.id', 'l.page_id')
    .innerJoin('workspaces as w', 'w.id', 'p.workspace_id')
    .innerJoin('user as u', 'u.id', 'l.created_by')
    .select(['l.page_id as pageId', 'u.name as sharedBy'])
    .where('l.token', '=', token)
    .where('p.deleted_at', 'is', null)
    .where('w.deleted_at', 'is', null)
    .executeTakeFirst();
  return page ?? null;
}
