import { coverSchema, DEFAULT_COVER } from '@folio/document';
import type { ListedDeletedPage, ListedPage, PageListing } from '@folio/protocol';
import type { IDBPObjectStore, StoreNames } from 'idb';
import type { LocalStore } from '../local-store';
import type { DeletedPage, LocalSchema, Page } from '../schema';

export interface ListDifference {
  /** Pages with content on the server that this device doesn't have yet. */
  behind: ListedPage[];
  /** Pages on this device that the server didn't list. */
  missing: string[];
  /** Pages with edits or images of this device that its person may no longer add. */
  refused: string[];
}

/**
 * Takes over the server's page list. Null if this device has changes the server hasn't heard
 * of: its list is then out of date, and taking it over would undo them for a moment.
 */
export async function applyServerList(
  store: LocalStore,
  { pages: listed, deletedPages }: Pick<PageListing, 'pages' | 'deletedPages'>,
): Promise<ListDifference | null> {
  const transaction = store.db.transaction(PAGE_STORES, 'readwrite');
  const pages = transaction.objectStore('pages');
  const updates = transaction.objectStore('updates');
  const images = transaction.objectStore('images');
  if ((await transaction.objectStore('commands').count()) > 0) return null;

  const local = new Map((await pages.getAll()).map((page) => [page.id, page]));
  const canRestore = deletedPages.map((page) => toDeletedPage(page, local.get(page.id)));
  const behind: ListedPage[] = [];
  const refused: string[] = [];
  let changed = await replaceDeletedPages(transaction.objectStore('deletedPages'), canRestore);
  for (const page of listed) {
    const known = local.get(page.id);
    local.delete(page.id);
    if (known?.headTag !== page.headTag) behind.push(page);
    const hasContent = (await updates.index('byPage').getKey(page.id)) !== undefined;
    const isUnsent = (await updates.index('unsent').getKey(page.id)) !== undefined;
    if (page.role === 'viewer') {
      const hasUnsentImage = (await images.index('unsent').getKey(page.id)) !== undefined;
      if (isUnsent || hasUnsentImage) refused.push(page.id);
    }
    const next = toLocalPage(page, known, { hasContent, isUnsent });
    if (JSON.stringify(next) === JSON.stringify(known)) continue;
    await pages.put(next);
    changed = true;
  }
  await transaction.done;
  if (changed) store.publish({ type: 'pages-changed' });
  const missing = [...local.values()].filter((page) => page.deletedWith === null);
  return { behind, missing: missing.map((page) => page.id), refused };
}

type DeletedPageStore = IDBPObjectStore<
  LocalSchema,
  ArrayLike<StoreNames<LocalSchema>>,
  'deletedPages',
  'readwrite'
>;

/** True if anything is different now. */
async function replaceDeletedPages(
  store: DeletedPageStore,
  next: readonly DeletedPage[],
): Promise<boolean> {
  const byId = (a: DeletedPage, b: DeletedPage) => a.id.localeCompare(b.id);
  const before = await store.getAll();
  if (JSON.stringify(before.sort(byId)) === JSON.stringify(next.toSorted(byId))) return false;
  await store.clear();
  for (const page of next) await store.put(page);
  return true;
}

/** Its last words may never have reached the server, so what is here names it better. */
function toDeletedPage(page: ListedDeletedPage, known: Page | undefined): DeletedPage {
  return {
    id: page.id,
    workspaceId: page.workspaceId,
    kind: page.kind,
    title: known?.title ?? page.title,
    cover: known?.cover ?? coverSchema.safeParse(page.cover).data ?? DEFAULT_COVER,
    deletedAt: Date.parse(page.deletedAt),
    pagesInside: page.pagesInside,
  };
}

/** The content on this device is newer than the server's copy of its title and first words. */
function toLocalPage(
  page: ListedPage,
  known: Page | undefined,
  { hasContent, isUnsent }: { hasContent: boolean; isUnsent: boolean },
): Page {
  const cover = coverSchema.safeParse(page.cover);
  const updatedAt = Date.parse(page.updatedAt);
  const summary =
    known && hasContent
      ? { title: known.title, preview: known.preview, cover: known.cover }
      : { title: page.title, preview: page.preview, cover: cover.data ?? DEFAULT_COVER };
  return {
    id: page.id,
    workspaceId: page.workspaceId,
    parentId: page.parentId,
    kind: page.kind,
    sortKey: page.sortKey,
    schemaVersion: isUnsent
      ? Math.max(page.schemaVersion, known?.schemaVersion ?? 0)
      : page.schemaVersion,
    ...summary,
    role: page.role,
    isPinned: page.isPinned,
    people: page.people,
    post: page.post && {
      ...page.post,
      hasNewerChanges: page.post.hasNewerChanges || (isUnsent && page.post.status === 'published'),
    },
    createdAt: Date.parse(page.createdAt),
    updatedAt: known && isUnsent ? Math.max(updatedAt, known.updatedAt) : updatedAt,
    deletedWith: null,
    headTag: known?.headTag ?? null,
  };
}

/** This device now has everything the server had when it gave this tag. */
export async function saveHeadTag(
  store: LocalStore,
  pageId: string,
  headTag: string,
): Promise<void> {
  const transaction = store.db.transaction('pages', 'readwrite');
  const page = await transaction.store.get(pageId);
  if (page) await transaction.store.put({ ...page, headTag });
  await transaction.done;
}

/** Everything that belongs to a page, and the changes that wait. */
const PAGE_STORES = ['pages', 'updates', 'commands', 'tasks', 'images', 'deletedPages'] as const;

/**
 * Deleted pages stay for as long as they can be restored. They may have edits that the server
 * doesn't have, and this way they come back without a connection too.
 */
export async function forgetDeletedPages(store: LocalStore): Promise<void> {
  const transaction = store.db.transaction(PAGE_STORES, 'readwrite');
  if ((await transaction.objectStore('commands').count()) > 0) return;
  const canRestore = new Set(await transaction.objectStore('deletedPages').getAllKeys());
  for await (const row of transaction.objectStore('pages')) {
    if (row.value.deletedWith === null || canRestore.has(row.value.deletedWith)) continue;
    const updates = transaction.objectStore('updates').index('byPage');
    for await (const update of updates.iterate(row.value.id)) await update.delete();
    const images = transaction.objectStore('images').index('byPage');
    for await (const image of images.iterate(row.value.id)) await image.delete();
    await transaction.objectStore('tasks').delete(row.value.id);
    await row.delete();
  }
  await transaction.done;
}
