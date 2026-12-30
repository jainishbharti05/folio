import { createPageState, SCHEMA_VERSION, type Cover } from '@folio/document';
import type { PageChange, Role } from '@folio/protocol';
import type { LocalStore } from './local-store';
import {
  canMoveInto,
  childrenOf,
  sortKeyAfter,
  withDescendants,
  type PagePosition,
} from './page-tree';
import type { Page, PageKind } from './schema';

export interface PageListTools {
  newId: () => string;
  now: () => number;
  newCover: () => Cover;
}

export interface NewPage {
  workspaceId: string;
  position: PagePosition;
  /** What this person may do in the workspace. The server says it again later. */
  role?: Role;
  /** A note, unless it is given. */
  kind?: Exclude<PageKind, 'tasks'>;
}

/** What to write: the rows that change, the news for the server, and a new page's first state. */
interface Outcome {
  rows: Page[];
  change: PageChange;
  firstState?: Uint8Array;
}

/**
 * The page list on this device. Every change is stored in one transaction with a command
 * that will tell the server, so the list works offline and nothing is forgotten.
 */
export class PageList {
  readonly #store: LocalStore;
  readonly #tools: PageListTools;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  #pages: readonly Page[] = [];
  #reloading: Promise<void>;

  private constructor(store: LocalStore, tools: PageListTools) {
    this.#store = store;
    this.#tools = tools;
    this.#stopListening = store.subscribe((event) => {
      if (event.type === 'pages-changed') this.#reloading = this.#reload();
    });
    this.#reloading = this.#reload();
  }

  static async open(store: LocalStore, tools: PageListTools): Promise<PageList> {
    const list = new PageList(store, tools);
    await list.#reloading;
    return list;
  }

  /** Notes, drawings and posts that are not deleted. A new array after every change. */
  readonly getPages = (): readonly Page[] => this.#pages;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  async create({ workspaceId, position, role = 'owner', kind = 'text' }: NewPage): Promise<string> {
    const pageId = this.#tools.newId();
    const now = this.#tools.now();
    const cover = this.#tools.newCover();

    await this.#apply((pages) => {
      const placement = {
        workspaceId,
        parentId: position.parentId,
        kind,
        sortKey: sortKeyAfter(siblings(pages, workspaceId, position.parentId), position.afterId),
        schemaVersion: SCHEMA_VERSION,
      } as const;
      const page: Page = {
        id: pageId,
        ...placement,
        title: '',
        preview: '',
        cover,
        role,
        people: [],
        post: null,
        createdAt: now,
        updatedAt: now,
        deletedWith: null,
        headTag: null,
      };
      return {
        rows: [page],
        change: { type: 'create', pageId, ...placement },
        firstState: createPageState(cover),
      };
    });
    return pageId;
  }

  /** Returns false, and changes nothing, if the page would end up inside itself. */
  async move(pageId: string, position: PagePosition): Promise<boolean> {
    return this.#apply((pages) => {
      const page = pages.find((candidate) => candidate.id === pageId);
      if (!page || !canMoveInto(pages, pageId, position.parentId)) return null;
      const others = siblings(pages, page.workspaceId, position.parentId).filter(
        (sibling) => sibling.id !== pageId,
      );
      const placement = {
        parentId: position.parentId,
        sortKey: sortKeyAfter(others, position.afterId),
      };
      return { rows: [{ ...page, ...placement }], change: { type: 'move', pageId, ...placement } };
    });
  }

  /** Deletes the page and the pages inside it. `restore` brings back the same set. */
  async delete(pageId: string): Promise<void> {
    await this.#apply((pages) => ({
      rows: withDescendants(pages, pageId).map((page) => ({ ...page, deletedWith: pageId })),
      change: { type: 'delete', pageId },
    }));
  }

  async restore(pageId: string): Promise<void> {
    await this.#apply((_pages, deleted) => ({
      rows: deleted
        .filter((page) => page.deletedWith === pageId)
        .map((page) => ({ ...page, deletedWith: null })),
      change: { type: 'restore', pageId },
    }));
  }

  close(): void {
    this.#stopListening();
    this.#listeners.clear();
  }

  /**
   * Reads the rows, decides, and writes, in one transaction. Another tab may have changed
   * the list, so the decision never uses the copy in memory.
   */
  async #apply(decide: (pages: Page[], deleted: Page[]) => Outcome | null): Promise<boolean> {
    const transaction = this.#store.db.transaction(['pages', 'updates', 'commands'], 'readwrite');
    const rows = (await transaction.objectStore('pages').getAll()).filter(isShown);
    const outcome = decide(
      rows.filter((page) => page.deletedWith === null),
      rows.filter((page) => page.deletedWith !== null),
    );
    if (!outcome) return false;

    const { change, firstState } = outcome;
    const writes: Promise<unknown>[] = outcome.rows.map((page) =>
      transaction.objectStore('pages').put(page),
    );
    writes.push(transaction.objectStore('commands').add({ id: this.#tools.newId(), change }));
    if (firstState) {
      const { pageId } = change;
      writes.push(
        transaction.objectStore('updates').add({ pageId, update: firstState, unsentIn: pageId }),
      );
    }
    await Promise.all([...writes, transaction.done]);

    this.#store.publish({ type: 'pages-changed' });
    this.#store.publish({ type: 'command-added' });
    await this.#reloading;
    return true;
  }

  async #reload(): Promise<void> {
    const rows = await this.#store.db.getAll('pages');
    this.#pages = rows.filter((page) => isShown(page) && page.deletedWith === null);
    for (const listener of this.#listeners) listener();
  }
}

/** The list of tasks without a note has its own place in the app. */
function isShown({ kind }: Page): boolean {
  return kind !== 'tasks';
}

function siblings(pages: Page[], workspaceId: string, parentId: string | null): Page[] {
  return childrenOf(pages, parentId).filter((page) => page.workspaceId === workspaceId);
}
