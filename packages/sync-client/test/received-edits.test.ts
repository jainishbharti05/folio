import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import * as Y from 'yjs';
import { loadUpdates } from '../src/document-rows';
import { LocalStore } from '../src/local-store';
import { ReceivedEdits } from '../src/sync/received-edits';

test('edits that arrive during a write share the next one', async () => {
  const store = await LocalStore.open(randomUUID());
  const pageId = randomUUID();
  const doc = new Y.Doc();
  const updates: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array) => updates.push(update));
  for (const letter of 'hello') doc.getText('body').insert(doc.getText('body').length, letter);

  const received = new ReceivedEdits(store);
  await Promise.all(updates.map((update) => received.add(pageId, update)));

  const stored = await loadUpdates(store, pageId);
  const copy = new Y.Doc();
  for (const update of stored) Y.applyUpdate(copy, update);
  expect(copy.getText('body').toJSON()).toBe('hello');
  expect(stored).toHaveLength(2);
  store.close();
});
