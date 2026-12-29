import { randomUUID } from 'node:crypto';
import { DEFAULT_COVER } from '@folio/document';
import { LocalStore, PageList } from '../src/index';

export const WORKSPACE = randomUUID();
export const TOP = { parentId: null, afterId: null };

/** A store of its own for each test. Open it twice with one id to act as two tabs. */
export function openTab(userId: string = randomUUID()): Promise<LocalStore> {
  return LocalStore.open(userId);
}

export function openPageList(store: LocalStore, now = () => 1_000): Promise<PageList> {
  return PageList.open(store, { newId: randomUUID, now, newCover: () => DEFAULT_COVER });
}
