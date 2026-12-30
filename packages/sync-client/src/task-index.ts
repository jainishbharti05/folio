import type { PageTask } from '@folio/document';
import type { LocalStore } from './local-store';

/** A task and the page it is on. */
export interface ListedTask extends PageTask {
  pageId: string;
  /** A task list without a note has the id of its workspace. */
  workspaceId: string;
  isInNote: boolean;
  canEdit: boolean;
}

/**
 * The tasks of every page on this device, without opening the pages. It is a copy that is
 * renewed whenever a page's content is stored.
 */
export class TaskIndex {
  readonly #store: LocalStore;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  #tasks: readonly ListedTask[] = [];
  #missingPages = 0;
  #reloading: Promise<void>;

  private constructor(store: LocalStore) {
    this.#store = store;
    this.#stopListening = store.subscribe(({ type }) => {
      if (type === 'tasks-changed' || type === 'pages-changed') this.#reloading = this.#reload();
    });
    this.#reloading = this.#reload();
  }

  static async open(store: LocalStore): Promise<TaskIndex> {
    const index = new TaskIndex(store);
    await index.#reloading;
    return index;
  }

  /** In the order of each page. The same array until a task changes. */
  readonly getTasks = (): readonly ListedTask[] => this.#tasks;

  /** Pages whose content has not reached this device, so their tasks are not listed yet. */
  readonly getMissingPages = (): number => this.#missingPages;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  close(): void {
    this.#stopListening();
    this.#listeners.clear();
  }

  async #reload(): Promise<void> {
    const [pages, rows, withContent] = await Promise.all([
      this.#store.db.getAll('pages'),
      this.#store.db.getAll('tasks'),
      this.#listPagesWithContent(),
    ]);
    const present = new Map(
      pages.filter((page) => !page.deletedWith).map((page) => [page.id, page]),
    );
    const tasks = rows.flatMap(({ pageId, tasks }) => {
      const page = present.get(pageId);
      if (!page) return [];
      const { workspaceId, kind, role } = page;
      const place = {
        pageId,
        workspaceId,
        isInNote: kind !== 'tasks',
        canEdit: role !== 'viewer',
      };
      return tasks.map((task) => ({ ...place, ...task }));
    });
    const missingPages = [...present.keys()].filter((id) => !withContent.has(id)).length;

    const isSame = JSON.stringify(tasks) === JSON.stringify(this.#tasks);
    if (isSame && missingPages === this.#missingPages) return;
    if (!isSame) this.#tasks = tasks;
    this.#missingPages = missingPages;
    for (const listener of this.#listeners) listener();
  }

  /** Reads keys only, one per page. */
  async #listPagesWithContent(): Promise<Set<string>> {
    const pages = new Set<string>();
    const index = this.#store.db.transaction('updates').store.index('byPage');
    let cursor = await index.openKeyCursor(null, 'nextunique');
    while (cursor) {
      pages.add(cursor.key);
      cursor = await cursor.continue();
    }
    return pages;
  }
}
