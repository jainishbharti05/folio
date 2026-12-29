import 'fake-indexeddb/auto';
import { getBody } from '@folio/document';
import { expect, test } from 'vitest';
import * as Y from 'yjs';
import { findUnsentBlocks } from '../src/index';
import { markSent, readUnsent, saveEdit } from '../src/document-rows';
import { openTab } from './tools';

const PAGE = 'page';

test('finds the blocks with edits the server does not have', async () => {
  const store = await openTab();
  const doc = new Y.Doc();
  const body = getBody(doc);
  const saving: Promise<void>[] = [];
  doc.on('update', (update: Uint8Array) => saving.push(saveEdit(store, PAGE, update)));
  const unsent = async () => {
    await Promise.all(saving);
    return findUnsentBlocks(store, PAGE, doc);
  };
  const paragraph = (text: string) => {
    const element = new Y.XmlElement('paragraph');
    element.insert(0, [new Y.XmlText(text)]);
    return element;
  };
  const textOf = (index: number) => (body.get(index) as Y.XmlElement).get(0) as Y.XmlText;

  body.insert(0, ['one', 'two', 'three', 'four'].map(paragraph));
  expect(await unsent()).toEqual([0, 1, 2, 3]);

  const rows = await readUnsent(store, PAGE);
  if (rows) await markSent(store, PAGE, rows);
  expect(await unsent()).toEqual([]);

  textOf(1).insert(3, '!');
  expect(await unsent()).toEqual([1]);
  textOf(3).delete(0, 2);
  expect(await unsent()).toEqual([1, 3]);
  (body.get(2) as Y.XmlElement).setAttribute('textAlign', 'center');
  expect(await unsent()).toEqual([1, 2, 3]);
  body.delete(0, 1);
  expect(await unsent()).toEqual([0, 1, 2]);
  store.close();
});
