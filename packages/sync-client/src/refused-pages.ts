import { getBody, listImageIds } from '@folio/document';
import * as Y from 'yjs';
import type { LocalStore } from './local-store';
import { childrenOf, sortKeyAfter } from './page-tree';
import type { RefusedPage, StoredImage } from './schema';
import { findTouchedBlocks } from './unsent-blocks';

/** Everything that belongs to a page, and what was refused. */
const STORES = ['pages', 'updates', 'tasks', 'images', 'refused'] as const;

export interface KeepTools {
  personalWorkspaceId: string;
  newId: () => string;
  now: () => number;
}

/**
 * The server doesn't take this device's edits of a page any more, or the page is gone for this
 * person. An edit can't be taken out of a Yjs document again. So the whole copy, with the edits,
 * is put aside until the person says what to do with it, and the page starts over empty or goes
 * away. Without edits that are only here, there is nothing to put aside.
 */
export async function setAside(
  store: LocalStore,
  pageId: string,
  { canStillRead, newId }: { canStillRead: boolean; newId: () => string },
): Promise<void> {
  const transaction = store.db.transaction(STORES, 'readwrite');
  const pages = transaction.objectStore('pages');
  const updates = transaction.objectStore('updates').index('byPage');
  const imageRows = transaction.objectStore('images').index('byPage');
  const [page, rows, images] = await Promise.all([
    pages.get(pageId),
    updates.getAll(pageId),
    imageRows.getAll(pageId),
  ]);
  if (!page) return;
  const unsent = rows.filter((row) => row.unsentIn !== undefined).map((row) => row.update);
  const hasUnsent = unsent.length > 0 || images.some((image) => image.unsentIn !== undefined);
  if (canStillRead && !hasUnsent) return;

  const isKept = hasUnsent && page.deletedWith === null && rows.length > 0;
  if (isKept) {
    const { title, preview, cover, kind, schemaVersion } = page;
    const update = Y.mergeUpdates(rows.map((row) => row.update));
    await transaction.objectStore('refused').add({
      id: newId(),
      title,
      preview,
      cover,
      // What is kept is always a note: a workspace has only one task list, and the copy of a post
      // isn't meant for the blog.
      kind: kind === 'drawing' ? 'drawing' : 'text',
      schemaVersion,
      canStillRead,
      ...describe(update, unsent, images),
      update,
      images,
      tasks: (await transaction.objectStore('tasks').get(pageId))?.tasks ?? [],
    });
  }
  for await (const row of updates.iterate(pageId)) await row.delete();
  for await (const row of imageRows.iterate(pageId)) {
    if (!canStillRead || row.value.unsentIn !== undefined) await row.delete();
  }
  if (canStillRead) {
    // Without a tag, the content is fetched again.
    await pages.put({ ...page, headTag: null });
  } else {
    await pages.delete(pageId);
    await transaction.objectStore('tasks').delete(pageId);
  }
  await transaction.done;
  store.publish({ type: 'content-replaced', pageId });
  store.publish({ type: 'pages-changed' });
  if (isKept) store.publish({ type: 'refused-changed' });
}

function describe(update: Uint8Array, unsent: Uint8Array[], images: StoredImage[]) {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, update);
  const here = new Set(images.map(({ id }) => id));
  const result = {
    editedBlocks:
      unsent.length > 0 ? findTouchedBlocks(getBody(doc), Y.mergeUpdates(unsent)).length : 0,
    missingImages: listImageIds(doc).filter((id) => !here.has(id)).length,
  };
  doc.destroy();
  return result;
}

/** Copies of notes with edits that nobody else will get, until the person decides. */
export class RefusedPages {
  readonly #store: LocalStore;
  readonly #tools: KeepTools;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  #pages: readonly RefusedPage[] = [];
  #reloading: Promise<void>;

  private constructor(store: LocalStore, tools: KeepTools) {
    this.#store = store;
    this.#tools = tools;
    this.#stopListening = store.subscribe(({ type }) => {
      if (type === 'refused-changed') this.#reloading = this.#reload();
    });
    this.#reloading = this.#reload();
  }

  static async open(store: LocalStore, tools: KeepTools): Promise<RefusedPages> {
    const refused = new RefusedPages(store, tools);
    await refused.#reloading;
    return refused;
  }

  readonly getPages = (): readonly RefusedPage[] => this.#pages;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Makes it a new note among this person's own. Null if another tab has decided already. */
  async keep(id: string): Promise<string | null> {
    const transaction = this.#store.db.transaction([...STORES, 'commands'], 'readwrite');
    const refused = await transaction.objectStore('refused').get(id);
    if (!refused) return null;
    const pages = transaction.objectStore('pages');
    const pageId = this.#tools.newId();
    const workspaceId = this.#tools.personalWorkspaceId;
    const others = (await pages.getAll()).filter((page) => page.workspaceId === workspaceId);
    const { title, preview, cover, kind, schemaVersion } = refused;
    const placement = {
      workspaceId,
      parentId: null,
      kind,
      sortKey: sortKeyAfter(childrenOf(others, null), null),
      schemaVersion,
    };
    const now = this.#tools.now();
    await pages.add({
      id: pageId,
      ...placement,
      title,
      preview,
      cover,
      role: 'owner',
      isPinned: false,
      people: [],
      post: null,
      createdAt: now,
      updatedAt: now,
      deletedWith: null,
      headTag: null,
    });
    await transaction
      .objectStore('updates')
      .add({ pageId, update: refused.update, unsentIn: pageId });
    // The server keeps images by page, so the new note uploads its own.
    for (const image of refused.images) {
      await transaction.objectStore('images').add({ ...image, pageId, unsentIn: pageId });
    }
    if (refused.tasks.length > 0) {
      await transaction.objectStore('tasks').add({ pageId, tasks: refused.tasks });
    }
    await transaction
      .objectStore('commands')
      .add({ id: this.#tools.newId(), change: { type: 'create', pageId, ...placement } });
    await transaction.objectStore('refused').delete(id);
    await transaction.done;
    this.#store.publish({ type: 'pages-changed' });
    this.#store.publish({ type: 'tasks-changed' });
    this.#store.publish({ type: 'command-added' });
    this.#store.publish({ type: 'refused-changed' });
    await this.#reloading;
    return pageId;
  }

  async discard(id: string): Promise<void> {
    await this.#store.db.delete('refused', id);
    this.#store.publish({ type: 'refused-changed' });
    await this.#reloading;
  }

  close(): void {
    this.#stopListening();
    this.#listeners.clear();
  }

  async #reload(): Promise<void> {
    this.#pages = await this.#store.db.getAll('refused');
    for (const listener of this.#listeners) listener();
  }
}
