import { sql, type Transaction } from 'kysely';
import type { Database } from './database';
import { unpublishPages } from './posts';
import type { AccessRole, PageKind, Schema } from './schema';

export type PageChange =
  | {
      type: 'create';
      pageId: string;
      workspaceId: string;
      parentId: string | null;
      sortKey: string;
      kind: PageKind;
      schemaVersion: number;
    }
  | { type: 'move'; pageId: string; parentId: string | null; sortKey: string }
  | { type: 'delete'; pageId: string }
  | { type: 'restore'; pageId: string }
  | { type: 'pin'; pageId: string; isPinned: boolean };

export interface PageCommand {
  id: string;
  change: PageChange;
}

/** `no-access` also covers pages that don't exist, so nobody can probe for them. */
export type CommandRefusal = 'no-access' | 'id-taken' | 'would-loop';
export type CommandResult = { applied: true } | { applied: false; reason: CommandRefusal };

type Trx = Transaction<Schema>;

const APPLIED: CommandResult = { applied: true };
const refuse = (reason: CommandRefusal): CommandResult => ({ applied: false, reason });

/** Applies a change to the page list once, however often the command arrives. */
export async function applyPageCommand(
  db: Database,
  userId: string,
  { id, change }: PageCommand,
): Promise<CommandResult> {
  return db.transaction().execute(async (trx) => {
    // A retry can overlap with the first try, so the second waits here for the first.
    await lock(trx, `command:${id}`);
    const earlier = await trx
      .selectFrom('applied_commands')
      .select('result')
      .where('command_id', '=', id)
      .where('user_id', '=', userId)
      .executeTakeFirst();
    if (earlier) return earlier.result as CommandResult;

    const result = await apply(trx, userId, change);
    await trx
      .insertInto('applied_commands')
      .values({ command_id: id, user_id: userId, result: JSON.stringify(result) })
      .execute();
    return result;
  });
}

async function apply(trx: Trx, userId: string, change: PageChange): Promise<CommandResult> {
  if (change.type === 'create') return create(trx, userId, change);
  if (change.type === 'pin') return pin(trx, userId, change);

  const page = await trx
    .selectFrom('pages')
    .select(['workspace_id', 'kind'])
    .where('id', '=', change.pageId)
    .executeTakeFirst();
  // The list of tasks without a note stays where it is.
  if (!page || page.kind === 'tasks' || !(await canArrange(trx, userId, page.workspace_id)))
    return refuse('no-access');

  // One change to a workspace's tree at a time, or two moves could together make a loop.
  await lock(trx, `tree:${page.workspace_id}`);
  switch (change.type) {
    case 'move':
      return move(trx, page.workspace_id, change);
    case 'delete':
      return remove(trx, change.pageId);
    case 'restore':
      return restore(trx, page.workspace_id, change.pageId);
  }
}

async function create(
  trx: Trx,
  userId: string,
  change: Extract<PageChange, { type: 'create' }>,
): Promise<CommandResult> {
  if (!(await canArrange(trx, userId, change.workspaceId))) return refuse('no-access');
  await lock(trx, `tree:${change.workspaceId}`);
  const created = await trx
    .insertInto('pages')
    .values({
      id: change.pageId,
      workspace_id: change.workspaceId,
      parent_id: await usableParent(trx, change.workspaceId, change.parentId),
      sort_key: change.sortKey,
      kind: change.kind,
      schema_version: change.schemaVersion,
      created_by: userId,
    })
    .onConflict((conflict) => conflict.column('id').doNothing())
    .returning('id')
    .executeTakeFirst();
  // Another device made the task list first. There is only one, so this is the same.
  return created || change.kind === 'tasks' ? APPLIED : refuse('id-taken');
}

async function move(
  trx: Trx,
  workspaceId: string,
  { pageId, parentId, sortKey }: Extract<PageChange, { type: 'move' }>,
): Promise<CommandResult> {
  const parent = await usableParent(trx, workspaceId, parentId);
  if (parent && (await isInside(trx, parent, pageId))) return refuse('would-loop');
  await trx
    .updateTable('pages')
    .set({ parent_id: parent, sort_key: sortKey })
    .where('id', '=', pageId)
    .execute();
  return APPLIED;
}

/**
 * Deletes the page and the pages inside it, and unpublishes their posts. Ones deleted earlier keep
 * their own mark.
 */
async function remove(trx: Trx, pageId: string): Promise<CommandResult> {
  const { rows } = await sql<{ id: string }>`
    WITH RECURSIVE inside AS (
      SELECT id FROM pages WHERE id = ${pageId} AND deleted_at IS NULL
      UNION
      SELECT p.id FROM pages p JOIN inside ON p.parent_id = inside.id WHERE p.deleted_at IS NULL
    )
    UPDATE pages SET deleted_at = now(), deleted_with = ${pageId}
    WHERE id IN (SELECT id FROM inside)
    RETURNING id
  `.execute(trx);
  await unpublishPages(
    trx,
    rows.map(({ id }) => id),
  );
  return APPLIED;
}

async function restore(trx: Trx, workspaceId: string, pageId: string): Promise<CommandResult> {
  await trx
    .updateTable('pages')
    .set({ deleted_at: null, deleted_with: null })
    .where('deleted_with', '=', pageId)
    .execute();
  // The page around it may have been deleted since. Then it comes back at the top level.
  const page = await trx
    .selectFrom('pages')
    .select('parent_id')
    .where('id', '=', pageId)
    .executeTakeFirstOrThrow();
  await trx
    .updateTable('pages')
    .set({ parent_id: await usableParent(trx, workspaceId, page.parent_id) })
    .where('id', '=', pageId)
    .execute();
  return APPLIED;
}

/** A pin is personal, so whoever can read the page may set one. */
async function pin(
  trx: Trx,
  userId: string,
  { pageId, isPinned }: Extract<PageChange, { type: 'pin' }>,
): Promise<CommandResult> {
  if (!isPinned) {
    await trx
      .deleteFrom('page_pins')
      .where('user_id', '=', userId)
      .where('page_id', '=', pageId)
      .execute();
    return APPLIED;
  }
  const { rows } = await sql`
    SELECT 1 FROM pages
    WHERE id = ${pageId} AND kind <> 'tasks' AND effective_role(id, ${userId}) IS NOT NULL
  `.execute(trx);
  if (rows.length === 0) return refuse('no-access');
  await trx
    .insertInto('page_pins')
    .values({ user_id: userId, page_id: pageId })
    .onConflict((conflict) => conflict.columns(['user_id', 'page_id']).doNothing())
    .execute();
  return APPLIED;
}

/** Creating, moving and deleting pages needs a role in the workspace, not only on one page. */
async function canArrange(trx: Trx, userId: string, workspaceId: string): Promise<boolean> {
  const member = await trx
    .selectFrom('workspace_members as m')
    .innerJoin('workspaces as w', 'w.id', 'm.workspace_id')
    .select('m.role')
    .where('m.workspace_id', '=', workspaceId)
    .where('m.user_id', '=', userId)
    .where('w.deleted_at', 'is', null)
    .executeTakeFirst();
  return member !== undefined && CAN_EDIT.has(member.role);
}

const CAN_EDIT: ReadonlySet<AccessRole> = new Set(['editor', 'owner']);

/**
 * The parent if it is still there, otherwise the top level. While this person was offline,
 * someone may have deleted it, and the page they made inside must not be lost with it.
 */
async function usableParent(
  trx: Trx,
  workspaceId: string,
  parentId: string | null,
): Promise<string | null> {
  if (parentId === null) return null;
  const parent = await trx
    .selectFrom('pages')
    .select('id')
    .where('id', '=', parentId)
    .where('workspace_id', '=', workspaceId)
    .where('kind', '<>', 'tasks')
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return parent?.id ?? null;
}

async function isInside(trx: Trx, pageId: string, ancestorId: string): Promise<boolean> {
  const result = await sql<{ inside: boolean }>`
    WITH RECURSIVE around AS (
      SELECT id, parent_id FROM pages WHERE id = ${pageId}
      UNION
      SELECT p.id, p.parent_id FROM pages p JOIN around ON p.id = around.parent_id
    )
    SELECT EXISTS (SELECT 1 FROM around WHERE id = ${ancestorId}) AS inside
  `.execute(trx);
  return result.rows[0]?.inside ?? false;
}

/** Always in the same order, so two moves in opposite directions don't wait for each other. */
export async function lockTrees(trx: Trx, workspaceIds: readonly string[]): Promise<void> {
  for (const id of [...new Set(workspaceIds)].sort()) await lock(trx, `tree:${id}`);
}

/** Held until the transaction ends. */
async function lock(trx: Trx, name: string): Promise<void> {
  await sql`SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))`.execute(trx);
}
