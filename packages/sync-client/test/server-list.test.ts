import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import type { ListedDeletedPage } from '@folio/protocol';
import { beforeEach, expect, test } from 'vitest';
import { listUnsentPages, type LocalStore, type PageList } from '../src/index';
import { applyServerList, forgetDeletedPages } from '../src/sync/server-list';
import { openPageList, openTab, TOP, WORKSPACE } from './tools';

let store: LocalStore;
let list: PageList;

beforeEach(async () => {
  store = await openTab();
  list = await openPageList(store);
});

const listed = (id: string): ListedDeletedPage => ({
  id,
  workspaceId: WORKSPACE,
  kind: 'text',
  title: 'Trip',
  cover: null,
  deletedAt: new Date(5_000).toISOString(),
  pagesInside: 0,
});

/** As if the server had heard of every change. */
const answer = async (deletedPages: ListedDeletedPage[]) => {
  await store.db.clear('commands');
  await applyServerList(store, { pages: [], deletedPages });
};

const stored = () => store.db.getAllKeys('pages');

test('a deleted page stays here with its edits for as long as it can be restored', async () => {
  const pageId = await list.create({ workspaceId: WORKSPACE, position: TOP });
  expect(await listUnsentPages(store)).toEqual([pageId]);
  await list.delete(pageId);
  // The server takes no edits of a deleted page, so they don't count as waiting.
  expect(await listUnsentPages(store)).toEqual([]);

  await answer([listed(pageId)]);
  await forgetDeletedPages(store);
  expect(await stored()).toEqual([pageId]);
  await list.restore(pageId);
  expect(await listUnsentPages(store)).toEqual([pageId]);
});

test('a page that can no longer be restored goes from this device', async () => {
  const pageId = await list.create({ workspaceId: WORKSPACE, position: TOP });
  await list.delete(pageId);
  await answer([]);
  await forgetDeletedPages(store);
  expect(await stored()).toEqual([]);
  expect(await store.db.count('updates')).toBe(0);
});

test('a page that was deleted on another device is listed, and not here to restore', async () => {
  const pageId = randomUUID();
  await answer([listed(pageId)]);
  const again = await openPageList(store);
  expect(again.getDeletedPages()).toMatchObject([{ id: pageId, title: 'Trip', deletedAt: 5_000 }]);
  expect(await again.restore(pageId)).toBe(false);
  expect(again.getDeletedPages()).toEqual([]);
});
