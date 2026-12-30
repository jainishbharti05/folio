import { canOpen } from '@folio/document';
import type { ServerMessage } from '@folio/protocol';
import { listUnsentPages } from '../document-rows';
import { dropImagesNotSeenSince, listUnsentImages, type ImageKey } from '../image-rows';
import type { LocalStore, StoreEvent } from '../local-store';
import type { Presence } from '../presence';
import { setAside } from '../refused-pages';
import { Connection } from './connection';
import { ImageUploads } from './image-uploads';
import {
  PageSync,
  readStateVector,
  refreshSummary,
  saveMissing,
  type StateMessage,
} from './page-sync';
import { ReceivedEdits } from './received-edits';
import { SignedOut, type ServerApi } from './server-api';
import { saveWorkspaces } from '../workspace-list';
import { applyServerList, forgetDeletedPages, saveHeadTag } from './server-list';

/**
 * `connecting` is the first try after opening the app, `reconnecting` the first one after
 * losing a connection. If that fails too, it is `offline`, and tries go on in the background.
 * The last two need the person: signing in again, or a newer app.
 */
export type ConnectionState =
  'connecting' | 'online' | 'offline' | 'reconnecting' | 'signed-out' | 'update-required';

export interface SyncStatus {
  connection: ConnectionState;
  /** When the server and this device last agreed on every page. This device's clock. */
  lastSyncedAt: number | null;
  /** Pages with edits or images that are only on this device. */
  unsentPages: ReadonlySet<string>;
  unsentImages: readonly ImageKey[];
}

export type PageState = 'synced' | 'syncing' | 'refused';

export interface SyncOptions {
  store: LocalStore;
  api: ServerApi;
  openSocket: () => WebSocket;
  now: () => number;
  random: () => number;
  newId: () => string;
  onError?: (error: unknown) => void;
}

const FIRST_RETRY_MS = 1_000;
const LONGEST_RETRY_MS = 30_000;
/** News about the list comes in bursts, about once a second while someone types. */
const LIST_DELAY_MS = 200;
const COUNT_DELAY_MS = 300;
const CHECK_EVERY_MS = 60_000;
const KEEP_UNSEEN_IMAGES_MS = 30 * 24 * 60 * 60_000;
/** Together these stay well under the server's limit on messages per second. */
const FETCHES_AT_ONCE = 4;
const FETCH_ROUND_MS = 100;

interface Watched {
  watchers: number;
  /** How many of the watchers are screens. The others only send what is stored. */
  screens: number;
  /** Null while there is no connection. */
  sync: PageSync | null;
}

/** Keeps this device and the server in step, for as long as the tab is open. */
export class SyncEngine {
  readonly #options: SyncOptions;
  readonly #received: ReceivedEdits;
  readonly #uploads: ImageUploads;
  readonly #listeners = new Set<() => void>();
  readonly #watched = new Map<string, Watched>();
  readonly #presences = new Map<string, Presence>();
  readonly #answers = new Map<string, (answer: StateMessage | null) => void>();
  #status: SyncStatus = {
    connection: 'connecting',
    lastSyncedAt: null,
    unsentPages: new Set(),
    unsentImages: [],
  };
  #connection: Connection | null = null;
  #isReady = false;
  #failures = 0;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #listTimer: ReturnType<typeof setTimeout> | undefined;
  #countTimer: ReturnType<typeof setTimeout> | undefined;
  #checkTimer: ReturnType<typeof setInterval> | undefined;
  #stopListening: (() => void) | undefined;
  #sendingCommands: Promise<void> | null = null;
  #catchingUp: Promise<void> | null = null;
  #catchUpAgain = false;
  /** Tells a count of unsent pages that it is out of date. */
  #editsSeen = 0;
  #isStopped = true;
  #hasNetwork = true;

  constructor(options: SyncOptions) {
    this.#options = options;
    this.#received = new ReceivedEdits(options.store);
    this.#uploads = new ImageUploads({
      store: options.store,
      api: options.api,
      onChange: () => void this.#countUnsent(),
      onSignedOut: this.#report,
    });
  }

  start(): void {
    this.#isStopped = false;
    this.#stopListening = this.#options.store.subscribe(this.#onStoreEvent);
    this.#checkTimer = setInterval(() => this.#catchUp(), CHECK_EVERY_MS);
    void this.#countUnsent();
    const { store, now } = this.#options;
    void forgetDeletedPages(store)
      .then(() => dropImagesNotSeenSince(store, now() - KEEP_UNSEEN_IMAGES_MS))
      .catch(this.#report)
      .then(() => this.#connect());
  }

  stop(): void {
    this.#isStopped = true;
    this.#uploads.stop();
    this.#stopListening?.();
    clearInterval(this.#checkTimer);
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#listTimer);
    clearTimeout(this.#countTimer);
    this.#connection?.close();
    this.#listeners.clear();
  }

  readonly getStatus = (): SyncStatus => this.#status;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getPageState(pageId: string): PageState {
    const sync = this.#watched.get(pageId)?.sync;
    if (sync?.refusal || this.#uploads.hasRefused(pageId)) return 'refused';
    const hasUnsentImage = this.#status.unsentImages.some((image) => image.pageId === pageId);
    return sync?.isSettled && !hasUnsentImage ? 'synced' : 'syncing';
  }

  /** Keeps a page in step while it is on the screen. Returns a function that stops it. */
  watch(pageId: string): () => void {
    return this.#watch(pageId, true);
  }

  #watch(pageId: string, isScreen: boolean): () => void {
    const watched = this.#watched.get(pageId) ?? { watchers: 0, screens: 0, sync: null };
    watched.watchers += 1;
    if (isScreen) watched.screens += 1;
    this.#watched.set(pageId, watched);
    if (this.#isReady && !watched.sync) this.#openPage(pageId, watched);

    let released = false;
    return () => {
      if (released) return;
      released = true;
      watched.watchers -= 1;
      if (isScreen) watched.screens -= 1;
      if (watched.watchers > 0) return;
      this.#watched.delete(pageId);
      if (!watched.sync) return;
      watched.sync.end();
      this.#connection?.send({ type: 'close', pageId });
    };
  }

  /**
   * Shows others what this tab points at on a page that it watches, and the other way round.
   * Returns a function that stops it.
   */
  sharePresence(pageId: string, presence: Presence): () => void {
    this.#presences.set(pageId, presence);
    if (this.#watched.get(pageId)?.sync?.isJoined) this.#connectPresence(pageId);
    return () => {
      presence.leave();
      if (this.#presences.get(pageId) === presence) this.#presences.delete(pageId);
    };
  }

  #connectPresence(pageId: string): void {
    this.#presences
      .get(pageId)
      ?.connect((presence) => this.#connection?.send({ type: 'presence', pageId, presence }));
  }

  /** The person came back to the app or pressed Retry. */
  retryNow(): void {
    if (this.#isReady) this.#catchUp();
    else if (!this.#connection && !this.#needsPerson()) this.#connect();
  }

  /** What the browser says about the network. Without one, trying only wastes battery. */
  setNetwork(available: boolean): void {
    this.#hasNetwork = available;
    if (this.#needsPerson()) return;
    if (available) {
      this.#failures = 0;
      this.retryNow();
      return;
    }
    clearTimeout(this.#retryTimer);
    this.#connection?.close();
    this.#setConnection('offline');
  }

  // The connection

  #connect(): void {
    clearTimeout(this.#retryTimer);
    if (this.#isStopped || this.#connection || this.#needsPerson()) return;
    if (!this.#hasNetwork) {
      this.#setConnection('offline');
      return;
    }
    this.#connection = new Connection(this.#options.openSocket(), {
      onReady: this.#onReady,
      onMessage: (message) => this.#background(this.#receive(message)),
      onClose: this.#onClose,
    });
  }

  readonly #onReady = (): void => {
    this.#isReady = true;
    this.#setConnection('online');
    this.#options.store.publish({ type: 'images-arrived' });
    for (const [pageId, watched] of this.#watched) this.#openPage(pageId, watched);
    this.#catchUp();
  };

  readonly #onClose = (): void => {
    const wasReady = this.#isReady;
    this.#connection = null;
    this.#isReady = false;
    this.#uploads.stop();
    for (const watched of this.#watched.values()) {
      watched.sync?.end();
      watched.sync = null;
    }
    for (const presence of this.#presences.values()) presence.disconnect();
    for (const answer of this.#answers.values()) answer(null);
    this.#answers.clear();
    if (this.#isStopped || this.#needsPerson()) return;

    this.#setConnection(wasReady && this.#hasNetwork ? 'reconnecting' : 'offline');
    if (!this.#hasNetwork) return;
    const wait = Math.min(LONGEST_RETRY_MS, FIRST_RETRY_MS * 2 ** this.#failures);
    this.#failures += 1;
    // Spread out, so a restarted server doesn't get everyone at the same moment.
    const spread = 0.5 + this.#options.random() / 2;
    this.#retryTimer = setTimeout(() => this.#connect(), wait * spread);
    // A refused WebSocket doesn't say why. If the session ended, this finds out.
    if (!wasReady) this.#background(this.#options.api.readList());
  };

  #needsPerson(): boolean {
    const { connection } = this.#status;
    return connection === 'signed-out' || connection === 'update-required';
  }

  async #receive(message: ServerMessage): Promise<void> {
    const { store } = this.#options;
    switch (message.type) {
      case 'state':
        await saveMissing(store, message);
        this.#answer(message.pageId, message);
        this.#watched.get(message.pageId)?.sync?.join();
        this.#connectPresence(message.pageId);
        return;
      case 'presence':
        this.#presences.get(message.pageId)?.receive(message.presence);
        return;
      case 'update':
        await this.#received.add(message.pageId, message.update);
        // An open page keeps its title and tasks in the lists up to date itself.
        if (!this.#watched.get(message.pageId)?.screens) {
          await refreshSummary(store, message.pageId);
        }
        return;
      case 'ack':
        await this.#watched.get(message.pageId)?.sync?.confirmed(message.seq);
        return;
      case 'reject':
        this.#watched.get(message.pageId)?.sync?.refused(message.reason);
        this.#catchUp();
        return;
      case 'role':
        if (message.role === null) {
          this.#answer(message.pageId, null);
          this.#closePage(message.pageId);
        }
        this.#catchUpSoon();
        return;
      case 'list-changed':
        // The server says this after an upload too.
        store.publish({ type: 'images-arrived' });
        this.#catchUpSoon();
        return;
      case 'update-required':
        if (message.pageId !== null) {
          // The page list has the version it needs, and the screen asks for the update.
          this.#answer(message.pageId, null);
          this.#closePage(message.pageId);
          this.#catchUpSoon();
          return;
        }
        this.#setConnection('update-required');
        this.#connection?.close();
    }
  }

  // Open pages

  #openPage(pageId: string, watched: Watched): void {
    const sync = new PageSync(pageId, {
      store: this.#options.store,
      send: (message) => this.#connection?.send(message),
      onChange: () => this.#notify(),
      onError: this.#report,
      onSilence: () => this.#connection?.close(),
    });
    watched.sync = sync;
    // The server has to know a new page before it can be opened there.
    this.#background(this.#sendCommands().then(() => sync.open()));
  }

  /** The server doesn't let this device in. If the page is listed later, it is opened again. */
  #closePage(pageId: string): void {
    const watched = this.#watched.get(pageId);
    watched?.sync?.end();
    if (watched) watched.sync = null;
    this.#presences.get(pageId)?.disconnect();
  }

  readonly #onStoreEvent = (event: StoreEvent, fromOtherTab: boolean): void => {
    if (event.type === 'edits-sent') this.#countUnsentSoon();
    if (event.type === 'command-added') {
      // A new page is stored together with its first content.
      this.#editsSeen += 1;
      void this.#countUnsent();
      if (!fromOtherTab) this.#catchUpSoon();
    }
    if (event.type === 'image-added') {
      this.#editsSeen += 1;
      void this.#countUnsent();
      // Another tab may be about to close, so every tab tries.
      if (this.#isReady) this.#background(this.#sendCommands().then(() => this.#uploads.send()));
    }
    if (event.type !== 'document-updated' || !event.unsent) return;
    this.#editsSeen += 1;
    if (!this.#status.unsentPages.has(event.pageId)) void this.#countUnsent();
    // The tab that made the edit sends it.
    if (fromOtherTab) return;
    const watched = this.#watched.get(event.pageId);
    if (watched) watched.sync?.edited();
    else this.#background(this.#sendClosedPage(event.pageId));
  };

  // The page list, and pages that are not open

  #catchUpSoon(): void {
    this.#listTimer ??= setTimeout(() => {
      this.#listTimer = undefined;
      this.#catchUp();
    }, LIST_DELAY_MS);
  }

  #catchUp(): void {
    if (!this.#isReady) return;
    if (this.#catchingUp) {
      this.#catchUpAgain = true;
      return;
    }
    this.#catchingUp = this.#runCatchUp()
      .catch(this.#report)
      .finally(() => {
        this.#catchingUp = null;
        if (!this.#catchUpAgain) return;
        this.#catchUpAgain = false;
        this.#catchUp();
      });
  }

  async #runCatchUp(): Promise<void> {
    const { store, api } = this.#options;
    await this.#sendCommands();
    // Only now does the server know every page that an image can be on.
    if (this.#isReadyNow()) this.#uploads.start();
    const listing = await api.readList();
    const { pages: listed } = listing;
    await saveWorkspaces(store, listing.workspaces);
    const difference = await applyServerList(store, listing);
    if (!difference) {
      this.#catchUpAgain = true;
      return;
    }
    for (const { id, schemaVersion } of listed) {
      const watched = this.#watched.get(id);
      if (watched && !watched.sync && canOpen(schemaVersion)) this.#openPage(id, watched);
    }
    for (const pageId of difference.missing) await this.#checkMissing(pageId);
    for (const pageId of difference.refused) await this.#checkRefused(pageId);

    const unsent = (await listUnsentPages(store)).filter((id) => !this.#watched.has(id));
    for (const pageId of unsent) await this.#sendClosedPage(pageId);

    const behind = difference.behind.filter(({ id }) => !this.#watched.has(id));
    for (let start = 0; start < behind.length && this.#isReady; start += FETCHES_AT_ONCE) {
      const round = behind.slice(start, start + FETCHES_AT_ONCE);
      const pause = new Promise((resolve) => setTimeout(resolve, FETCH_ROUND_MS));
      await Promise.all(
        round.map(async ({ id, headTag }) => {
          if (await this.#fetchPage(id)) await saveHeadTag(store, id, headTag);
        }),
      );
      if (start + FETCHES_AT_ONCE < behind.length) await pause;
    }
    if (!this.#isReady) return;
    this.#failures = 0;
    this.#setStatus({ lastSyncedAt: this.#options.now() });
  }

  /** The list may be older than a page that another tab just made, so this asks once more. */
  async #checkMissing(pageId: string): Promise<void> {
    if (!this.#isReady || (await this.#fetchPage(pageId)) || !this.#isReadyNow()) return;
    const { store, newId } = this.#options;
    await setAside(store, pageId, { canStillRead: false, newId });
    void this.#countUnsent();
  }

  /**
   * This person may only read the page now. What was sent before that may still be confirmed, so
   * the server decides about every edit before the rest is put aside.
   */
  async #checkRefused(pageId: string): Promise<void> {
    await this.#sendClosedPage(pageId);
    if (!this.#isReadyNow()) return;
    const { store, newId } = this.#options;
    await setAside(store, pageId, { canStillRead: true, newId });
    void this.#countUnsent();
    const watched = this.#watched.get(pageId);
    if (watched) {
      this.#closePage(pageId);
      this.#connection?.send({ type: 'close', pageId });
      this.#openPage(pageId, watched);
    } else await this.#fetchPage(pageId);
  }

  /** Reading it through a method keeps TypeScript from remembering the value across `await`. */
  #isReadyNow(): boolean {
    return this.#isReady;
  }

  /** Opens a page as if it were on the screen until its edits are sent. */
  async #sendClosedPage(pageId: string): Promise<void> {
    if (!this.#isReady) return;
    const release = this.#watch(pageId, false);
    await this.#watched.get(pageId)?.sync?.settled();
    release();
  }

  /** False if there is no access, or the connection was lost. */
  async #fetchPage(pageId: string): Promise<boolean> {
    const stateVector = await readStateVector(this.#options.store, pageId);
    if (!this.#connection) return false;
    const answer = new Promise<StateMessage | null>((resolve) =>
      this.#answers.set(pageId, resolve),
    );
    this.#connection.send({ type: 'open', pageId, mode: 'once', stateVector });
    return (await answer) !== null;
  }

  #answer(pageId: string, message: StateMessage | null): void {
    this.#answers.get(pageId)?.(message);
    this.#answers.delete(pageId);
  }

  /** In order, one at a time. A refused change disappears with the next page list. */
  #sendCommands(): Promise<void> {
    this.#sendingCommands ??= this.#runCommands().finally(() => {
      this.#sendingCommands = null;
    });
    return this.#sendingCommands;
  }

  async #runCommands(): Promise<void> {
    const { store, api } = this.#options;
    for (;;) {
      const [key] = await store.db.getAllKeys('commands', null, 1);
      const command = key === undefined ? undefined : await store.db.get('commands', key);
      if (key === undefined) return;
      if (command) await api.sendCommand(command);
      await store.db.delete('commands', key);
    }
  }

  // Status

  #countUnsentSoon(): void {
    this.#countTimer ??= setTimeout(() => {
      this.#countTimer = undefined;
      void this.#countUnsent();
    }, COUNT_DELAY_MS);
  }

  async #countUnsent(): Promise<void> {
    const seen = this.#editsSeen;
    const { store } = this.#options;
    const unsent = await Promise.all([listUnsentPages(store), listUnsentImages(store)]).catch(
      () => null,
    );
    if (!unsent) return;
    if (seen !== this.#editsSeen) {
      this.#countUnsentSoon();
      return;
    }
    const [pages, unsentImages] = unsent;
    const unsentPages = new Set([...pages, ...unsentImages.map(({ pageId }) => pageId)]);
    const before = this.#status;
    const isSame =
      unsentImages.length === before.unsentImages.length &&
      unsentPages.size === before.unsentPages.size &&
      [...unsentPages].every((id) => before.unsentPages.has(id));
    if (!isSame) this.#setStatus({ unsentPages, unsentImages });
  }

  #setConnection(connection: ConnectionState): void {
    if (this.#status.connection !== connection) this.#setStatus({ connection });
  }

  #setStatus(change: Partial<SyncStatus>): void {
    this.#status = { ...this.#status, ...change };
    this.#notify();
  }

  #notify(): void {
    for (const listener of this.#listeners) listener();
  }

  #background(work: Promise<unknown>): void {
    work.catch(this.#report);
  }

  readonly #report = (error: unknown): void => {
    if (this.#isStopped) return;
    if (error instanceof SignedOut) {
      this.#setConnection('signed-out');
      this.#connection?.close();
      return;
    }
    this.#options.onError?.(error);
    // Starting over, with a growing pause, is the one way back from every half-finished step.
    this.#connection?.close();
  };
}
