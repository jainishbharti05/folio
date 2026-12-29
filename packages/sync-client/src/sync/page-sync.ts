import type { ClientMessage, RejectReason, ServerMessage } from '@folio/protocol';
import * as Y from 'yjs';
import {
  loadUpdates,
  markSent,
  readUnsent,
  saveReceived,
  saveSummary,
  type UnsentEdits,
} from '../document-rows';
import type { LocalStore } from '../local-store';

export type StateMessage = Extract<ServerMessage, { type: 'state' }>;

/** What this device has, in the form the server compares with. */
export async function readStateVector(store: LocalStore, pageId: string): Promise<Uint8Array> {
  const doc = await loadDoc(store, pageId);
  const stateVector = Y.encodeStateVector(doc);
  doc.destroy();
  return stateVector;
}

/** Stores the changes this device was missing. Nothing is written if there were none. */
export async function saveMissing(store: LocalStore, { pageId, update }: StateMessage) {
  const doc = await loadDoc(store, pageId);
  let news: Uint8Array | undefined;
  doc.on('update', (applied: Uint8Array) => (news = applied));
  Y.applyUpdate(doc, update);
  if (news) {
    await saveReceived(store, pageId, news);
    await saveSummary(store, pageId, doc);
  }
  doc.destroy();
}

/** Brings the page list and the task list in line with what is stored. */
export async function refreshSummary(store: LocalStore, pageId: string): Promise<void> {
  const doc = await loadDoc(store, pageId);
  await saveSummary(store, pageId, doc);
  doc.destroy();
}

async function loadDoc(store: LocalStore, pageId: string): Promise<Y.Doc> {
  const doc = new Y.Doc();
  const updates = await loadUpdates(store, pageId);
  if (updates.length > 0) Y.applyUpdate(doc, Y.mergeUpdates(updates));
  return doc;
}

export interface PageSyncOptions {
  store: LocalStore;
  send: (message: ClientMessage) => void;
  onChange: () => void;
  /** Reading or writing on this device failed. */
  onError: (error: unknown) => void;
  /** The server has not confirmed an edit for a long time, so the connection is probably dead. */
  onSilence: () => void;
}

const SILENCE_MS = 15_000;
/**
 * Reading and marking what is sent makes typing's own writes wait. So while someone types,
 * this happens a few times a second and not for every letter.
 */
const PAUSE_MS = 150;

/**
 * Keeps one page in step while it is open on one connection. Edits are read back from the
 * device's own storage, so everything stored is sent, whoever stored it and whenever.
 */
export class PageSync {
  readonly pageId: string;
  readonly #options: PageSyncOptions;
  readonly #settledListeners: (() => void)[] = [];
  #asked = false;
  #joined = false;
  #ended = false;
  #refusal: RejectReason | null = null;
  #lastSeq = 0;
  /** What is on its way. One update at a time, so edits meanwhile are merged. */
  #inFlight: UnsentEdits | null = null;
  #pause: ReturnType<typeof setTimeout> | undefined;
  #hasNews = true;
  #sending = false;
  #silence: ReturnType<typeof setTimeout> | undefined;

  constructor(pageId: string, options: PageSyncOptions) {
    this.pageId = pageId;
    this.#options = options;
  }

  /** The server has answered, and sends what others change from now on. */
  get isJoined(): boolean {
    return this.#joined && !this.#ended;
  }

  /** The server has everything this device has. */
  get isSettled(): boolean {
    return this.#joined && !this.#inFlight && !this.#hasNews && !this.#sending;
  }

  /** Why the server doesn't take the edits. They stay on this device. */
  get refusal(): RejectReason | null {
    return this.#refusal;
  }

  /** Resolves when everything is sent, or when it can't be. */
  settled(): Promise<void> {
    if (this.isSettled || this.#ended || this.#refusal) return Promise.resolve();
    return new Promise((resolve) => this.#settledListeners.push(resolve));
  }

  async open(): Promise<void> {
    const stateVector = await readStateVector(this.#options.store, this.pageId);
    if (this.#ended) return;
    this.#asked = true;
    this.#options.send({ type: 'open', pageId: this.pageId, mode: 'live', stateVector });
  }

  /**
   * Call it after the answer to `open` is stored. The answer to an earlier question about the
   * same page can arrive first, and that one doesn't count.
   */
  join(): void {
    if (!this.#asked) return;
    this.#joined = true;
    this.#sendUnsent();
    this.#changed();
  }

  /** There is a new edit on this device. */
  edited(): void {
    this.#hasNews = true;
    this.#sendUnsent();
    this.#changed();
  }

  async confirmed(seq: number): Promise<void> {
    if (!this.#inFlight || seq !== this.#lastSeq) return;
    clearTimeout(this.#silence);
    await markSent(this.#options.store, this.pageId, this.#inFlight);
    this.#inFlight = null;
    this.#pause = setTimeout(() => {
      this.#pause = undefined;
      this.#sendUnsent();
    }, PAUSE_MS);
    this.#changed();
  }

  refused(reason: RejectReason): void {
    clearTimeout(this.#silence);
    this.#refusal = reason;
    this.#inFlight = null;
    this.#changed();
  }

  /** The connection or the page is closed. Unsent edits stay marked for the next time. */
  end(): void {
    this.#ended = true;
    clearTimeout(this.#silence);
    clearTimeout(this.#pause);
    this.#changed();
  }

  #sendUnsent(): void {
    if (!this.#joined || this.#ended || this.#refusal) return;
    if (this.#inFlight || this.#sending || this.#pause || !this.#hasNews) return;
    this.#sending = true;
    this.#hasNews = false;
    void readUnsent(this.#options.store, this.pageId)
      .then((unsent) => {
        this.#sending = false;
        if (this.#ended) return;
        if (unsent) {
          this.#lastSeq += 1;
          this.#inFlight = unsent;
          this.#silence = setTimeout(this.#options.onSilence, SILENCE_MS);
          const { pageId } = this;
          this.#options.send({
            type: 'update',
            pageId,
            seq: this.#lastSeq,
            update: unsent.update,
          });
        } else {
          this.#sendUnsent();
        }
        this.#changed();
      })
      .catch((error: unknown) => {
        this.#sending = false;
        this.#hasNews = true;
        this.#options.onError(error);
      });
  }

  #changed(): void {
    if (this.isSettled || this.#ended || this.#refusal) {
      for (const resolve of this.#settledListeners.splice(0)) resolve();
    }
    this.#options.onChange();
  }
}
