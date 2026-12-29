import { SCHEMA_VERSION, summarize, type PageSummary } from '@folio/document';
import * as Y from 'yjs';
import type { LocalStore } from './local-store';

/** `failed` means the last edits exist only in memory, for example because the disk is full. */
export type SaveState = 'saved' | 'saving' | 'failed';

export interface OpenDocumentOptions {
  now: () => number;
  /** How long to wait before trying to save again after a failure. */
  retryDelayMs?: number;
}

const DEFAULT_RETRY_DELAY_MS = 5_000;
/** Loading many small updates is slower than loading one, so they are merged past this count. */
const MERGE_ABOVE = 200;

/** A page document that saves itself. Every edit is on its way to the disk before typing goes on. */
export class OpenDocument {
  readonly pageId: string;
  readonly doc = new Y.Doc();
  readonly #store: LocalStore;
  readonly #now: () => number;
  readonly #retryDelayMs: number;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  readonly #saving = new Set<Promise<void>>();
  /** Edits that could not be saved. They are tried again together. */
  #failed: Uint8Array[] = [];
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #state: SaveState = 'saved';
  #closed = false;

  private constructor(store: LocalStore, pageId: string, options: OpenDocumentOptions) {
    this.pageId = pageId;
    this.#store = store;
    this.#now = options.now;
    this.#retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.#stopListening = store.subscribe((event) => {
      if (event.type === 'document-updated' && event.pageId === pageId) {
        // It is stored already, so `this` as origin keeps it from being saved again. An edit
        // made here comes back too, and applying it a second time changes nothing.
        Y.applyUpdate(this.doc, event.update, this);
      }
    });
  }

  /** Null if the page has never been on this device. */
  static async open(
    store: LocalStore,
    pageId: string,
    options: OpenDocumentOptions,
  ): Promise<OpenDocument | null> {
    // Listens before it reads, so an edit from another tab cannot fall in between.
    const document = new OpenDocument(store, pageId, options);
    const updates = await loadUpdates(store, pageId);
    if (updates.length === 0) {
      await document.close();
      return null;
    }
    Y.applyUpdate(document.doc, Y.mergeUpdates(updates), document);
    document.doc.on('update', document.#onUpdate);
    await repairSummary(store, pageId, summarize(document.doc));
    return document;
  }

  readonly getSaveState = (): SaveState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /**
   * Lets go of the document once everything is saved. If saving fails, this keeps trying,
   * so leaving a page on a full device does not lose the edits while the app is open.
   */
  async close(): Promise<void> {
    if (this.#closed) return;
    this.#closed = true;
    this.#stopListening();
    this.#listeners.clear();
    clearTimeout(this.#retryTimer);
    while (this.#saving.size > 0 || this.#failed.length > 0) {
      await Promise.all(this.#saving);
      if (this.#failed.length === 0) continue;
      await delay(this.#retryDelayMs);
      this.#retry();
    }
    this.doc.destroy();
  }

  readonly #onUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin !== this) this.#save(update);
  };

  /** Starts at once and does not wait for earlier saves, so closing the tab loses nothing. */
  #save(update: Uint8Array): void {
    const saving = saveUpdate(this.#store, this.pageId, update)
      .then(
        () => this.#store.publish({ type: 'document-updated', pageId: this.pageId, update }),
        () => this.#failed.push(update),
      )
      .then(async () => {
        this.#saving.delete(saving);
        await this.#afterSave();
      });
    this.#saving.add(saving);
    if (this.#state === 'saved') this.#setState('saving');
  }

  async #afterSave(): Promise<void> {
    if (this.#saving.size > 0) return;
    if (this.#failed.length > 0) {
      this.#setState('failed');
      clearTimeout(this.#retryTimer);
      if (!this.#closed) this.#retryTimer = setTimeout(() => this.#retry(), this.#retryDelayMs);
      return;
    }
    this.#setState('saved');
    // The list can be a moment behind the document. If this fails, opening the page repairs it.
    await saveSummary(this.#store, this.pageId, summarize(this.doc), this.#now()).catch(ignore);
  }

  #retry(): void {
    if (this.#failed.length === 0) return;
    const update = Y.mergeUpdates(this.#failed);
    this.#failed = [];
    this.#save(update);
  }

  #setState(state: SaveState): void {
    if (this.#state === state) return;
    this.#state = state;
    for (const listener of this.#listeners) listener();
  }
}

function ignore(): void {
  // For work that is done again later anyway.
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function saveUpdate(store: LocalStore, pageId: string, update: Uint8Array): Promise<void> {
  const transaction = store.db.transaction('updates', 'readwrite');
  const added = transaction.store.add({ pageId, update });
  // Without this, the browser drops the transaction if the tab closes in the next moment.
  transaction.commit();
  await Promise.all([added, transaction.done]);
}

/**
 * Copies the title, first words and cover to the page list. The edit may have used blocks that
 * older versions don't know, so from now on the page needs this version.
 */
async function saveSummary(
  store: LocalStore,
  pageId: string,
  summary: PageSummary,
  editedAt: number,
): Promise<void> {
  const transaction = store.db.transaction('pages', 'readwrite');
  const page = await transaction.store.get(pageId);
  if (page) {
    const schemaVersion = Math.max(page.schemaVersion, SCHEMA_VERSION);
    await transaction.store.put({ ...page, ...summary, schemaVersion, updatedAt: editedAt });
  }
  await transaction.done;
  store.publish({ type: 'pages-changed' });
}

/** The tab may have closed after an edit was saved but before the list heard about it. */
async function repairSummary(
  store: LocalStore,
  pageId: string,
  summary: PageSummary,
): Promise<void> {
  const page = await store.db.get('pages', pageId);
  if (!page) return;
  const current =
    page.title === summary.title &&
    page.preview === summary.preview &&
    JSON.stringify(page.cover) === JSON.stringify(summary.cover);
  if (!current) await saveSummary(store, pageId, summary, page.updatedAt);
}

async function loadUpdates(store: LocalStore, pageId: string): Promise<Uint8Array[]> {
  const rows = await store.db.getAllFromIndex('updates', 'byPage', pageId);
  if (rows.length > MERGE_ABOVE) await mergeStoredUpdates(store, pageId);
  return rows.map((row) => row.update);
}

/** One transaction reads, replaces and deletes, so an edit saved meanwhile is never dropped. */
async function mergeStoredUpdates(store: LocalStore, pageId: string): Promise<void> {
  const transaction = store.db.transaction('updates', 'readwrite');
  const [rows, keys] = await Promise.all([
    transaction.store.index('byPage').getAll(pageId),
    transaction.store.index('byPage').getAllKeys(pageId),
  ]);
  const update = Y.mergeUpdates(rows.map((row) => row.update));
  await Promise.all([
    ...keys.map((key) => transaction.store.delete(key)),
    transaction.store.add({ pageId, update }),
    transaction.done,
  ]);
}
