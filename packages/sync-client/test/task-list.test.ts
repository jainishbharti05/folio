import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { addTask } from '@folio/document';
import { beforeEach, expect, test, vi } from 'vitest';
import { editTaskList, TaskIndex, type LocalStore } from '../src/index';
import { openPageList, openTab, WORKSPACE } from './tools';

const tools = { now: () => 5_000, newId: randomUUID };
let store: LocalStore;

beforeEach(async () => {
  store = await openTab();
});

const add = (text: string) =>
  editTaskList(store, WORKSPACE, tools, (doc) =>
    addTask(doc, { id: randomUUID(), text, assignee: 'asha' }),
  );

test('tasks without a note are listed, and say so', async () => {
  const index = await TaskIndex.open(store);
  await add('Buy stamps');
  await add('Call Ben');
  await vi.waitFor(() =>
    expect(index.getTasks()).toMatchObject([
      { text: 'Buy stamps', pageId: WORKSPACE, isInNote: false },
      { text: 'Call Ben', pageId: WORKSPACE, isInNote: false },
    ]),
  );
});

test('two tasks added at the same moment share one list, and both are kept', async () => {
  await Promise.all([add('Buy stamps'), add('Call Ben')]);
  expect(await store.db.count('pages')).toBe(1);
  expect(await store.db.count('commands')).toBe(1);
  const index = await TaskIndex.open(store);
  await vi.waitFor(() => expect(index.getTasks()).toHaveLength(2));
});

test('the list is not a note', async () => {
  const list = await openPageList(store);
  await add('Buy stamps');
  const pageId = await list.create({
    workspaceId: WORKSPACE,
    position: { parentId: null, afterId: null },
  });
  expect(list.getPages().map(({ id }) => id)).toEqual([pageId]);
});

test('a task can be added before the content of the list has arrived', async () => {
  await add('Buy stamps');
  await store.db.clear('updates');
  await store.db.clear('commands');
  await add('Call Ben');
  expect(await store.db.count('commands')).toBe(0);
  expect(await store.db.get('tasks', WORKSPACE)).toMatchObject({ tasks: [{ text: 'Call Ben' }] });
});
