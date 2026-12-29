import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { getTitle, SCHEMA_VERSION } from '@folio/document';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { OpenDocument, type LocalStore, type PageList } from '../src/index';
import { openPageList, openTab, TOP, WORKSPACE } from './tools';

const NOW = 5_000;

let userId: string;
let store: LocalStore;
let list: PageList;
let pageId: string;

beforeEach(async () => {
  userId = randomUUID();
  store = await openTab(userId);
  list = await openPageList(store);
  pageId = await list.create({ workspaceId: WORKSPACE, position: TOP });
});

async function openDocument(from = store, retryDelayMs = 10): Promise<OpenDocument> {
  const document = await OpenDocument.open(from, pageId, { now: () => NOW, retryDelayMs });
  if (!document) throw new Error('The page is not on this device.');
  return document;
}

function type(document: OpenDocument, text: string): void {
  const title = getTitle(document.doc);
  title.insert(title.length, text);
}

function saved(document: OpenDocument): Promise<void> {
  return vi.waitFor(() => expect(document.getSaveState()).toBe('saved'), { interval: 1 });
}

test('text is there after closing and opening the app', async () => {
  const document = await openDocument();
  type(document, 'Trip');
  type(document, ' to Hampi');
  await document.close();
  store.close();

  const reopened = await openDocument(await openTab(userId));
  expect(getTitle(reopened.doc).toJSON()).toBe('Trip to Hampi');
});

test('opening a page this device does not have gives null', async () => {
  expect(await OpenDocument.open(store, randomUUID(), { now: () => NOW })).toBeNull();
});

test('the page list shows the new title', async () => {
  const document = await openDocument();
  type(document, 'Trip');
  expect(document.getSaveState()).toBe('saving');
  await saved(document);
  await vi.waitFor(() =>
    expect(list.getPages()).toMatchObject([{ title: 'Trip', updatedAt: NOW }]),
  );
});

describe('when the device cannot save', () => {
  function breakStorage() {
    return vi.spyOn(store.db, 'transaction').mockImplementation(() => {
      throw new DOMException('The disk is full.', 'QuotaExceededError');
    });
  }

  test('leaving the page does not lose the edits', async () => {
    const document = await openDocument();
    const broken = breakStorage();
    type(document, 'Trip');
    const closing = document.close();
    await vi.waitFor(() => expect(broken.mock.calls.length).toBeGreaterThan(1));
    broken.mockRestore();
    await closing;
    expect(getTitle((await openDocument()).doc).toJSON()).toBe('Trip');
  });

  test('it says so, keeps the edits, and saves them once it can', async () => {
    const document = await openDocument();
    const broken = breakStorage();
    type(document, 'Trip');
    await vi.waitFor(() => expect(document.getSaveState()).toBe('failed'));
    type(document, ' to Hampi');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(document.getSaveState()).toBe('failed');

    broken.mockRestore();
    await saved(document);
    await document.close();
    expect(getTitle((await openDocument()).doc).toJSON()).toBe('Trip to Hampi');
  });
});

test('opening a page repairs a title the list missed', async () => {
  const document = await openDocument();
  type(document, 'Trip');
  await document.close();
  const page = await store.db.get('pages', pageId);
  if (!page) throw new Error('The page was not stored.');
  await store.db.put('pages', { ...page, title: '' });

  await openDocument();
  expect(await store.db.get('pages', pageId)).toEqual(page);
});

test('two tabs on one page show the same text, and store each edit once', async () => {
  const here = await openDocument();
  const there = await openDocument(await openTab(userId));
  type(here, 'Trip');
  await vi.waitFor(() => expect(getTitle(there.doc).toJSON()).toBe('Trip'));
  type(there, ' to Hampi');
  await vi.waitFor(() => expect(getTitle(here.doc).toJSON()).toBe('Trip to Hampi'));
  expect(await store.db.count('updates')).toBe(3);
});

test('many small updates are merged into one without changing the text', async () => {
  const document = await openDocument();
  for (let count = 0; count < 205; count += 1) {
    type(document, 'x');
    await saved(document);
  }
  await document.close();
  expect(await store.db.count('updates')).toBe(206);

  await (await openDocument()).close();
  expect(await store.db.count('updates')).toBe(1);
  expect(getTitle((await openDocument()).doc).toJSON()).toBe('x'.repeat(205));
});

test('editing a page from an older version marks it as needing this one, reading does not', async () => {
  const page = await store.db.get('pages', pageId);
  if (!page) throw new Error('The page is missing.');
  await store.db.put('pages', { ...page, schemaVersion: 1 });
  const readVersion = async () => (await store.db.get('pages', pageId))?.schemaVersion;

  const document = await openDocument();
  expect(await readVersion()).toBe(1);
  type(document, 'Trip');
  await vi.waitFor(async () => expect(await readVersion()).toBe(SCHEMA_VERSION));
});
