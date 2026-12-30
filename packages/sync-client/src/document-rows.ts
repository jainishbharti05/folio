import { listTasks, summarize } from '@folio/document';
import * as Y from 'yjs';
import type { LocalStore } from './local-store';
import { listDeletedPageIds } from './page-rows';
import type { StoredUpdate } from './schema';

/** Loading many small updates is slower than loading one, so they are merged past this count. */
const MERGE_ABOVE = 200;

/** Edits the server doesn't have yet, as one update, and the rows they are stored in. */
export interface UnsentEdits {
  keys: number[];
  update: Uint8Array;
}

/** Stores an edit made on this device. */
export async function saveEdit(
  store: LocalStore,
  pageId: string,
  update: Uint8Array,
): Promise<void> {
  const forget = store.journal?.keep(pageId, update);
  try {
    await addRow(store, { pageId, update, unsentIn: pageId });
  } finally {
    forget?.();
  }
}

/**
 * Stores the edits that a closing tab could not finish storing. An edit that another open tab
 * is storing right now may be here too. Having it twice changes nothing.
 */
export async function recoverEdits(store: LocalStore): Promise<void> {
  for (const { key, pageId, update } of store.journal?.readAll() ?? []) {
    const isOnDevice = (await store.db.getKey('pages', pageId)) !== undefined;
    if (isOnDevice) await addRow(store, { pageId, update, unsentIn: pageId });
    store.journal?.remove(key);
  }
}

/** Stores something the server sent, then shows it to every tab. */
export async function saveReceived(
  store: LocalStore,
  pageId: string,
  update: Uint8Array,
): Promise<void> {
  await addRow(store, { pageId, update });
  store.publish({ type: 'document-updated', pageId, update, unsent: false });
}

async function addRow(store: LocalStore, row: StoredUpdate): Promise<void> {
  const transaction = store.db.transaction('updates', 'readwrite');
  const added = transaction.store.add(row);
  // Without this, the browser drops the transaction if the tab closes in the next moment.
  transaction.commit();
  await Promise.all([added, transaction.done]);
}

export async function loadUpdates(store: LocalStore, pageId: string): Promise<Uint8Array[]> {
  const rows = await store.db.getAllFromIndex('updates', 'byPage', pageId);
  if (rows.length > MERGE_ABOVE) await mergeStoredUpdates(store, pageId);
  return rows.map((row) => row.update);
}

export async function readUnsent(store: LocalStore, pageId: string): Promise<UnsentEdits | null> {
  const transaction = store.db.transaction('updates');
  const index = transaction.store.index('unsent');
  const [rows, keys] = await Promise.all([index.getAll(pageId), index.getAllKeys(pageId)]);
  if (rows.length === 0) return null;
  return { keys, update: Y.mergeUpdates(rows.map((row) => row.update)) };
}

/**
 * Puts the edits back as one row that is no longer marked. Everything is requested at once,
 * because typing waits for this transaction, and waiting longer could lose the last letters
 * when the tab closes. If another tab merged the rows meanwhile, the edits are sent again,
 * which is harmless.
 */
export async function markSent(
  store: LocalStore,
  pageId: string,
  { keys, update }: UnsentEdits,
): Promise<void> {
  const transaction = store.db.transaction('updates', 'readwrite');
  const requests = [
    ...keys.map((key) => transaction.store.delete(key)),
    transaction.store.add({ pageId, update }),
  ];
  transaction.commit();
  await Promise.all([...requests, transaction.done]);
  store.publish({ type: 'edits-sent', pageId });
}

/** Edits of deleted pages stay here, and are sent if the page is restored. */
export async function listUnsentPages(store: LocalStore): Promise<string[]> {
  const deleted = await listDeletedPageIds(store);
  const pages: string[] = [];
  const index = store.db.transaction('updates').store.index('unsent');
  let cursor = await index.openKeyCursor(null, 'nextunique');
  while (cursor) {
    if (!deleted.has(cursor.key)) pages.push(cursor.key);
    cursor = await cursor.continue();
  }
  return pages;
}

/** Copies what the screens show without opening the document: title, preview, cover and tasks. */
export async function saveSummary(
  store: LocalStore,
  pageId: string,
  doc: Y.Doc,
  edit?: { schemaVersion: number; updatedAt: number },
): Promise<void> {
  const tasks = listTasks(doc);
  const transaction = store.db.transaction(['pages', 'tasks'], 'readwrite');
  const pageRows = transaction.objectStore('pages');
  const taskRows = transaction.objectStore('tasks');
  const [page, taskRow] = await Promise.all([pageRows.get(pageId), taskRows.get(pageId)]);
  const next = page && {
    ...page,
    ...summarize(doc),
    ...(edit && {
      schemaVersion: Math.max(page.schemaVersion, edit.schemaVersion),
      updatedAt: edit.updatedAt,
      // The server says the same once it has the edit.
      post: page.post && { ...page.post, hasNewerChanges: page.post.status === 'published' },
    }),
  };
  const pageChanged = next && !isEqual(next, page);
  const tasksChanged = next && !isEqual(tasks, taskRow?.tasks ?? []);
  if (pageChanged) await pageRows.put(next);
  if (tasksChanged && tasks.length > 0) await taskRows.put({ pageId, tasks });
  if (tasksChanged && tasks.length === 0) await taskRows.delete(pageId);
  await transaction.done;
  if (pageChanged) store.publish({ type: 'pages-changed' });
  if (tasksChanged) store.publish({ type: 'tasks-changed' });
}

/** For plain data that this app wrote itself, so the keys are always in the same order. */
function isEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * One transaction reads, replaces and deletes, so an edit saved meanwhile is never dropped.
 * What the server has and what it doesn't have stay apart.
 */
async function mergeStoredUpdates(store: LocalStore, pageId: string): Promise<void> {
  const transaction = store.db.transaction('updates', 'readwrite');
  const index = transaction.store.index('byPage');
  const [rows, keys] = await Promise.all([index.getAll(pageId), index.getAllKeys(pageId)]);
  const sent = rows.filter((row) => row.unsentIn === undefined).map((row) => row.update);
  const unsent = rows.filter((row) => row.unsentIn !== undefined).map((row) => row.update);
  await Promise.all([
    ...keys.map((key) => transaction.store.delete(key)),
    sent.length > 0 && transaction.store.add({ pageId, update: Y.mergeUpdates(sent) }),
    unsent.length > 0 &&
      transaction.store.add({ pageId, update: Y.mergeUpdates(unsent), unsentIn: pageId }),
    transaction.done,
  ]);
}
