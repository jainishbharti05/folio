import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import * as Y from 'yjs';
import { listUnsentPages, loadUpdates, saveEdit } from '../src/document-rows';
import { EditJournal, type JournalStorage } from '../src/edit-journal';
import { LocalStore } from '../src/local-store';
import { openLocalStore } from '../src/open-local-store';
import { openPageList, TOP, WORKSPACE } from './tools';

class FakeStorage implements JournalStorage {
  readonly items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  key = (index: number) => [...this.items.keys()][index] ?? null;
  getItem = (key: string) => this.items.get(key) ?? null;
  setItem = (key: string, value: string) => void this.items.set(key, value);
  removeItem = (key: string) => void this.items.delete(key);
}

function typed(text: string): Uint8Array {
  const doc = new Y.Doc();
  doc.getText('title').insert(0, text);
  return Y.encodeStateAsUpdate(doc);
}

async function openWithPage(userId: string, storage: JournalStorage) {
  const store = await LocalStore.open(userId, storage);
  const list = await openPageList(store);
  const pageId = await list.create({ workspaceId: WORKSPACE, position: TOP });
  list.close();
  return { store, pageId };
}

test('an edit is in the journal only while it is being stored', async () => {
  const storage = new FakeStorage();
  const { store, pageId } = await openWithPage(randomUUID(), storage);
  const saving = saveEdit(store, pageId, typed('Trip'));
  expect(storage.length).toBe(1);
  await saving;
  expect(storage.length).toBe(0);
  store.close();
});

test('an edit that was not stored is recovered and still has to be sent', async () => {
  const [userId, storage] = [randomUUID(), new FakeStorage()];
  const { store, pageId } = await openWithPage(userId, storage);
  const update = typed('Trip');
  const deletedPage = randomUUID();
  new EditJournal(storage, `folio-${userId}`).keep(pageId, update);
  new EditJournal(storage, `folio-${userId}`).keep(deletedPage, update);
  new EditJournal(storage, 'folio-someone-else').keep(pageId, update);
  store.close();

  const again = await openLocalStore(userId, storage);
  expect(await loadUpdates(again, pageId)).toContainEqual(update);
  expect(await listUnsentPages(again)).toEqual([pageId]);
  expect(await loadUpdates(again, deletedPage)).toEqual([]);
  expect(storage.length).toBe(1);

  new EditJournal(storage, `folio-${userId}`).keep(pageId, update);
  await again.erase();
  expect(storage.length).toBe(1);
});
