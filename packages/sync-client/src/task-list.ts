import { createPageState, DEFAULT_COVER, SCHEMA_VERSION } from '@folio/document';
import type * as Y from 'yjs';
import type { LocalStore } from './local-store';
import { editPage } from './open-document';
import type { Page } from './schema';

/** Any valid position. The list is not shown among the notes. */
const SORT_KEY = 'a0';

export interface TaskListTools {
  now: () => number;
  newId: () => string;
}

/**
 * Changes the tasks of a workspace that are not in a note. They are in a page with the id of
 * the workspace, so two devices that both make it while offline make the same one.
 */
export async function editTaskList(
  store: LocalStore,
  workspaceId: string,
  tools: TaskListTools,
  change: (doc: Y.Doc) => void,
): Promise<void> {
  await ensureTaskList(store, workspaceId, tools);
  await editPage(store, workspaceId, tools.now, change);
}

async function ensureTaskList(
  store: LocalStore,
  workspaceId: string,
  { now, newId }: TaskListTools,
): Promise<void> {
  const transaction = store.db.transaction(['pages', 'updates', 'commands'], 'readwrite');
  const pages = transaction.objectStore('pages');
  const updates = transaction.objectStore('updates');
  const isListed = (await pages.getKey(workspaceId)) !== undefined;
  const hasContent = (await updates.index('byPage').getKey(workspaceId)) !== undefined;

  if (!hasContent) {
    // If the server has the list already, its content is merged with this when it arrives.
    const update = createPageState(DEFAULT_COVER);
    await updates.add({ pageId: workspaceId, update, unsentIn: workspaceId });
  }
  if (!isListed) {
    const page = newTaskList(workspaceId, now());
    const { parentId, sortKey, kind, schemaVersion } = page;
    const placement = { workspaceId, parentId, sortKey, kind, schemaVersion };
    await pages.add(page);
    await transaction
      .objectStore('commands')
      .add({ id: newId(), change: { type: 'create', pageId: workspaceId, ...placement } });
  }
  await transaction.done;
  if (isListed) return;
  store.publish({ type: 'pages-changed' });
  store.publish({ type: 'command-added' });
}

function newTaskList(workspaceId: string, now: number): Page {
  return {
    id: workspaceId,
    workspaceId,
    parentId: null,
    sortKey: SORT_KEY,
    kind: 'tasks',
    title: '',
    preview: '',
    cover: DEFAULT_COVER,
    schemaVersion: SCHEMA_VERSION,
    role: 'owner',
    isPinned: false,
    people: [],
    post: null,
    createdAt: now,
    updatedAt: now,
    deletedWith: null,
    headTag: null,
  };
}
