import { SCHEMA_VERSION } from '@folio/document';
import * as Y from 'yjs';
import { loadUpdates, saveEdit, saveSummary } from './document-rows';
import type { LocalStore } from './local-store';
import { Presence } from './presence';

/** `failed` means the last edits exist only in memory, for example because the disk is full. */
export type SaveState = 'saved' | 'saving' | 'failed';

export interface OpenDocumentOptions {
  now: () => number;
  /** How long to wait before trying to save again after a failure. */
  retryDelayMs?: number;
  /** Changes are only for the screen. The server would refuse them. */
  isReadOnly?: boolean;
}

const DEFAULT_RETRY_DELAY_MS = 5_000;
/** Edits from others arrive in bursts, so the page list follows them with a short delay. */
const FOLLOW_DELAY_MS = 300;

/** A page document that saves itself. Every edit is on its way to the disk before typing goes on. */
export class OpenDocument {
  readonly pageId: string;
  readonly isReadOnly: boolean;
  readonly doc = new Y.Doc();
  /** Who else has the page open. Only while the sync engine shares it. */
  readonly presence = new Presence(this.doc);
  readonly #store: LocalStore;
  readonly #now: () => number;
  readonly #retryDelayMs: number;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  readonly #saving = new Set<Promise<void>>();
  /** Edits that could not be saved. They are tried again together. */
  #failed: Uint8Array[] = [];
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #followTimer: ReturnType<typeof setTimeout> | undefined;
  #state: SaveState = 'saved';
  #closed = false;
  /** What changes from now on is not stored. */
  #isFrozen = false;

  private constructor(store: LocalStore, pageId: string, options: OpenDocumentOptions) {
    this.pageId = pageId;
    this.#store = store;
    this.#now = options.now;
    this.isReadOnly = options.isReadOnly ?? false;
    this.#retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.#stopListening = store.subscribe((event) => {
      // An edit of the old content makes no sense in the new one.
      if (event.type === 'content-replaced' && event.pageId === pageId) this.#isFrozen = true;
      if (event.type === 'document-updated' && event.pageId === pageId) {
        // It is stored already, so `this` as origin keeps it from being saved again. An edit
        // made here comes back too, and applying it a second time changes nothing.
        Y.applyUpdate(this.doc, event.update, this);
        if (!event.unsent) this.#followOthers();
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
    // The tab may have closed after an edit was saved but before the list heard about it.
    await saveSummary(store, pageId, document.doc);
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
    this.presence.close();
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#followTimer);
    while (this.#saving.size > 0 || this.#failed.length > 0) {
      await Promise.all(this.#saving);
      if (this.#failed.length === 0) continue;
      await delay(this.#retryDelayMs);
      this.#retry();
    }
    this.doc.destroy();
  }

  readonly #onUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin !== this && !this.isReadOnly && !this.#isFrozen) this.#save(update);
  };

  /** Starts at once and does not wait for earlier saves, so closing the tab loses nothing. */
  #save(update: Uint8Array): void {
    const saving = saveEdit(this.#store, this.pageId, update)
      .then(
        () =>
          this.#store.publish({
            type: 'document-updated',
            pageId: this.pageId,
            update,
            unsent: true,
          }),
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
    // The edit may have used blocks that older versions don't know, so the page needs this one now.
    const edit = { schemaVersion: SCHEMA_VERSION, updatedAt: this.#now() };
    await saveSummary(this.#store, this.pageId, this.doc, edit).catch(ignore);
  }

  #followOthers(): void {
    this.#followTimer ??= setTimeout(() => {
      this.#followTimer = undefined;
      void saveSummary(this.#store, this.pageId, this.doc).catch(ignore);
    }, FOLLOW_DELAY_MS);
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

/** Changes a page that is not on the screen, and waits until the change is stored. */
export async function editPage(
  store: LocalStore,
  pageId: string,
  now: () => number,
  change: (doc: Y.Doc) => void,
): Promise<void> {
  const document = await OpenDocument.open(store, pageId, { now });
  if (!document) return;
  document.doc.transact(() => change(document.doc));
  await document.close();
}

function ignore(): void {
  // For work that is done again later anyway.
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
