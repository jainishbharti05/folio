import type { Cover, PageTask } from '@folio/document';
import type { PageCommand, Role } from '@folio/protocol';
import type { DBSchema, IDBPDatabase, IDBPTransaction, StoreNames } from 'idb';

/** `tasks` holds a workspace's tasks that are not in a note. It is not shown as a note. */
export type PageKind = 'text' | 'drawing' | 'tasks';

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
  /** This device's clock, for display. The server keeps its own times. */
  createdAt: number;
  updatedAt: number;
  /** The page whose deletion removed this one: itself or an ancestor. Null if not deleted. */
  deletedWith: string | null;
  /** The server's head tag when this device last fetched the content. Null means never. */
  headTag: string | null;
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
}

export const LOCAL_SCHEMA_VERSION = 4;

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
}
