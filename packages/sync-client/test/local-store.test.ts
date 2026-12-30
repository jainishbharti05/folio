import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { openDB } from 'idb';
import { expect, test } from 'vitest';
import { listUnsentPages, LocalStore } from '../src/index';

test('notes from before syncing are kept, and all count as unsent', async () => {
  const userId = randomUUID();
  const old = await openDB(`folio-${userId}`, 1, {
    upgrade(database) {
      database.createObjectStore('pages', { keyPath: 'id' });
      database
        .createObjectStore('updates', { autoIncrement: true })
        .createIndex('byPage', 'pageId');
      database.createObjectStore('commands', { autoIncrement: true });
    },
  });
  await old.add('pages', { id: 'trip', title: 'Trip' });
  for (const byte of [1, 2]) {
    await old.add('updates', { pageId: 'trip', update: Uint8Array.from([byte]) });
  }
  old.close();

  const store = await LocalStore.open(userId);
  expect(await store.db.get('pages', 'trip')).toEqual({
    id: 'trip',
    title: 'Trip',
    people: [],
    post: null,
    isPinned: false,
    headTag: null,
  });
  const updates = await store.db.getAllFromIndex('updates', 'byPage', 'trip');
  expect(updates.map(({ update }) => update[0])).toEqual([1, 2]);
  expect(await listUnsentPages(store)).toEqual(['trip']);
  store.close();
});
