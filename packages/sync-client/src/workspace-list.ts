import { coverSchema, DEFAULT_COVER } from '@folio/document';
import type { ListedWorkspace } from '@folio/protocol';
import type { LocalStore } from './local-store';
import type { Workspace } from './schema';

/** Takes over what the server says. Workspaces are only changed there. */
export async function saveWorkspaces(
  store: LocalStore,
  listed: readonly ListedWorkspace[],
): Promise<void> {
  const next = listed.map((workspace) => ({
    ...workspace,
    cover: coverSchema.safeParse(workspace.cover).data ?? DEFAULT_COVER,
  }));
  const transaction = store.db.transaction('workspaces', 'readwrite');
  const before = await transaction.store.getAll();
  if (JSON.stringify(before.sort(byKindAndName)) === JSON.stringify(next.toSorted(byKindAndName)))
    return;
  await transaction.store.clear();
  await Promise.all([
    ...next.map((workspace) => transaction.store.put(workspace)),
    transaction.done,
  ]);
  store.publish({ type: 'workspaces-changed' });
}

/** The workspaces this person is in, from the last time there was a connection. */
export class WorkspaceList {
  readonly #store: LocalStore;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  #workspaces: readonly Workspace[] = [];

  private constructor(store: LocalStore) {
    this.#store = store;
    this.#stopListening = store.subscribe(({ type }) => {
      if (type === 'workspaces-changed') void this.#reload();
    });
  }

  static async open(store: LocalStore): Promise<WorkspaceList> {
    const list = new WorkspaceList(store);
    await list.#reload();
    return list;
  }

  /** The personal one first, then teams by name. */
  readonly getWorkspaces = (): readonly Workspace[] => this.#workspaces;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  close(): void {
    this.#stopListening();
    this.#listeners.clear();
  }

  async #reload(): Promise<void> {
    this.#workspaces = (await this.#store.db.getAll('workspaces')).sort(byKindAndName);
    for (const listener of this.#listeners) listener();
  }
}

function byKindAndName(a: Workspace, b: Workspace): number {
  return a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}
