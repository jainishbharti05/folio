import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { changeTask, createTask, getBody } from '@folio/document';
import { beforeEach, expect, test, vi } from 'vitest';
import * as Y from 'yjs';
import { editPage, TaskIndex, type LocalStore, type PageList } from '../src/index';
import { openPageList, openTab, TOP, WORKSPACE } from './tools';

const now = () => 5_000;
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

/** Adds a task block with its text and fields. */
function addTask(doc: Y.Doc, taskId: string, text: string): void {
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText(text)]);
  const item = new Y.XmlElement('taskItem');
  item.setAttribute('taskId', taskId);
  item.insert(0, [paragraph]);
  const tasks = new Y.XmlElement('taskList');
  tasks.insert(0, [item]);
  getBody(doc).push([tasks]);
  createTask(doc, taskId, 'asha');
}

const texts = (index: TaskIndex) => index.getTasks().map(({ text }) => text);

test('lists the tasks of every page, with the page they are on', async () => {
  const other = await list.create({ workspaceId: WORKSPACE, position: TOP });
  await editPage(store, pageId, now, (doc) => addTask(doc, 't1', 'Pack'));
  await editPage(store, other, now, (doc) => addTask(doc, 't2', 'Call Ben'));
  const index = await TaskIndex.open(store);
  expect(
    index
      .getTasks()
      .map((task) => [task.pageId, task.id, task.text])
      .toSorted(),
  ).toEqual(
    [
      [pageId, 't1', 'Pack'],
      [other, 't2', 'Call Ben'],
    ].toSorted(),
  );
});

test('follows a change made in another tab', async () => {
  await editPage(store, pageId, now, (doc) => addTask(doc, 't1', 'Pack'));
  const index = await TaskIndex.open(await openTab(userId));
  await editPage(store, pageId, now, (doc) => changeTask(doc, 't1', { done: true }));
  await vi.waitFor(() => expect(index.getTasks()[0]?.done).toBe(true));
});

test('leaves out the tasks of a deleted page until it is restored', async () => {
  await editPage(store, pageId, now, (doc) => addTask(doc, 't1', 'Pack'));
  const index = await TaskIndex.open(store);
  await list.delete(pageId);
  await vi.waitFor(() => expect(texts(index)).toEqual([]));
  await list.restore(pageId);
  await vi.waitFor(() => expect(texts(index)).toEqual(['Pack']));
});

test('typing outside tasks does not count as a change', async () => {
  await editPage(store, pageId, now, (doc) => addTask(doc, 't1', 'Pack'));
  const index = await TaskIndex.open(store);
  const before = index.getTasks();
  await editPage(store, pageId, now, (doc) => doc.getText('title').insert(0, 'Trip'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(index.getTasks()).toBe(before);
});

test('counts the pages whose content is not on this device yet', async () => {
  const index = await TaskIndex.open(store);
  expect(index.getMissingPages()).toBe(0);
  const page = await store.db.get('pages', pageId);
  if (!page) throw new Error('The page is missing.');
  await store.db.put('pages', { ...page, id: 'listed-only' });
  store.publish({ type: 'pages-changed' });
  await vi.waitFor(() => expect(index.getMissingPages()).toBe(1));
});
