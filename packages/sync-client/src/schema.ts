import type { Cover, PageTask } from '@folio/document';
import type { PageCommand, PersonWithRole, Post, Role } from '@folio/protocol';
import type { DBSchema, IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';

/**
 * `tasks` holds a workspace's tasks that are not in a note. `post` was started in the blog. Neither
 * is listed as a note.
 */
export type PageKind = 'text' | 'drawing' | 'tasks' | 'post';

/** One row of the page list. Title, preview and cover are copies from the document. */
export interface Page {
  id: string;
  workspaceId: string;
  parentId: string | null;
  /** Position among pages with the same parent. Compared as plain strings. */
  sortKey: string;
  kind: PageKind;
  title: string;
  preview: string;
  cover: Cover;
  schemaVersion: number;
  role: Role;
  /** Pinned to the top by this person, for themselves. */
  isPinned: boolean;
  /** Whom the server says it is shared with. Empty for a page that is only in its workspace. */
  people: PersonWithRole[];
  /** What the server says about its post. Null for someone who isn't an owner. */
  post: Post | null;
  /** This device's clock, for display. The server keeps its own times. */
  createdAt: number;
  updatedAt: number;
  /** The page whose deletion removed this one: itself or an ancestor. Null if not deleted. */
  deletedWith: string | null;
  /** The server's head tag when this device last fetched the content. Null means never. */
  headTag: string | null;
}

/**
 * A page that was deleted and can still be restored. Its rows stay here too if it was deleted on
 * this device. Otherwise its content comes from the server again.
 */
export interface DeletedPage {
  id: string;
  workspaceId: string;
  kind: PageKind;
  title: string;
  cover: Cover;
  deletedAt: number;
  /** How many pages inside it come back with it. */
  pagesInside: number;
}

/** A workspace that this person is in, with the names of its members, so both work offline. */
export interface Workspace {
  id: string;
  kind: 'personal' | 'team';
  name: string;
  cover: Cover;
  role: Role;
  people: PersonWithRole[];
}

export interface StoredUpdate {
  pageId: string;
  update: Uint8Array;
  /** The page id again while the server doesn't have this update, and absent once it does. */
  unsentIn?: string;
}

export interface StoredImage {
  pageId: string;
  id: string;
  /** Bytes and not a Blob, which Safari can't store in every situation. */
  data: ArrayBuffer;
  type: string;
  /** When someone last looked at it, within a day. */
  seenAt: number;
  /** The page id again while the server doesn't have this image, and absent once it does. */
  unsentIn?: string;
}

/** A copy of a page with edits that the server refused. */
export interface RefusedPage extends Pick<Page, 'title' | 'preview' | 'cover' | 'schemaVersion'> {
  /** Not that of the page. The same page can be refused again. */
  id: string;
  kind: Extract<PageKind, 'text' | 'drawing'>;
  /** The page is still there to read. Otherwise it is gone for this person. */
  canStillRead: boolean;
  /** Zero if only the title, a task's fields or images were changed. */
  editedBlocks: number;
  /** Images in the note that this device has no copy of. */
  missingImages: number;
  update: Uint8Array;
  images: StoredImage[];
  tasks: PageTask[];
}

export interface LocalSchema extends DBSchema {
  pages: { key: string; value: Page };
  updates: {
    key: number;
    value: StoredUpdate;
    indexes: {
      byPage: string;
      /** Holds only what the server doesn't have, so writing an edit needs no second step. */
      unsent: string;
    };
  };
  commands: { key: number; value: PageCommand };
  /** Copies from the documents, for the Tasks screen. Pages without tasks have no row. */
  tasks: { key: string; value: { pageId: string; tasks: PageTask[] } };
  images: {
    key: [pageId: string, id: string];
    value: StoredImage;
    indexes: { byPage: string; unsent: string; seenAt: number };
  };
  refused: { key: string; value: RefusedPage };
  workspaces: { key: string; value: Workspace };
  deletedPages: { key: string; value: DeletedPage };
}

export const LOCAL_SCHEMA_VERSION = 8;

type UpgradeTransaction = IDBPTransaction<LocalSchema, StoreNames<LocalSchema>[], 'versionchange'>;

export async function upgradeLocalSchema(
  database: IDBPDatabase<LocalSchema>,
  oldVersion: number,
  transaction: UpgradeTransaction,
): Promise<void> {
  if (oldVersion < 1) {
    database.createObjectStore('pages', { keyPath: 'id' });
    const updates = database.createObjectStore('updates', { autoIncrement: true });
    updates.createIndex('byPage', 'pageId');
    database.createObjectStore('commands', { autoIncrement: true });
  }
  if (oldVersion < 2) {
    // Version 1 could not sync, so nothing in it has been sent.
    const updates = transaction.objectStore('updates');
    updates.createIndex('unsent', 'unsentIn');
    for await (const row of updates) await row.update({ ...row.value, unsentIn: row.value.pageId });
    for await (const row of transaction.objectStore('pages')) {
      await row.update({ ...row.value, headTag: null });
    }
  }
  // Pages could not contain tasks before this version, so there is nothing to fill in.
  if (oldVersion < 3) database.createObjectStore('tasks', { keyPath: 'pageId' });
  if (oldVersion < 4) {
    const images = database.createObjectStore('images', { keyPath: ['pageId', 'id'] });
    images.createIndex('byPage', 'pageId');
    images.createIndex('unsent', 'unsentIn');
    images.createIndex('seenAt', 'seenAt');
  }
  if (oldVersion < 5) {
    database.createObjectStore('refused', { keyPath: 'id' });
    for await (const row of transaction.objectStore('pages')) {
      await row.update({ ...row.value, people: [] });
    }
  }
  // They come with the next page list.
  if (oldVersion < 6) database.createObjectStore('workspaces', { keyPath: 'id' });
  if (oldVersion < 7) {
    for await (const row of transaction.objectStore('pages')) {
      await row.update({ ...row.value, post: null });
    }
  }
  if (oldVersion < 8) {
    // What can be restored comes with the next page list.
    database.createObjectStore('deletedPages', { keyPath: 'id' });
    for await (const row of transaction.objectStore('pages')) {
      await row.update({ ...row.value, isPinned: false });
    }
  }
}
