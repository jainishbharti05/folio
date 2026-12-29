import type { Cover } from '@folio/document';
import type { DBSchema } from 'idb';

export type PageKind = 'text' | 'drawing';
export type Role = 'viewer' | 'editor' | 'owner';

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
}

/** A change to the page list, as the server will hear it. */
export type PageChange =
  | {
      type: 'create';
      pageId: string;
      workspaceId: string;
      parentId: string | null;
      sortKey: string;
      kind: PageKind;
      schemaVersion: number;
    }
  | { type: 'move'; pageId: string; parentId: string | null; sortKey: string }
  | { type: 'delete'; pageId: string }
  | { type: 'restore'; pageId: string };

/** A change waiting to be sent. The id lets the server ignore a repeat. */
export interface PageCommand {
  id: string;
  change: PageChange;
}

export interface LocalSchema extends DBSchema {
  pages: { key: string; value: Page };
  updates: {
    key: number;
    value: { pageId: string; update: Uint8Array };
    indexes: { byPage: string };
  };
  commands: { key: number; value: PageCommand };
}

export const LOCAL_SCHEMA_VERSION = 1;
