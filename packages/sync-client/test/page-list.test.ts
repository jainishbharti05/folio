import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import * as fc from 'fast-check';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { buildTree, type LocalStore, type PageList, type PageNode } from '../src/index';
import { openPageList, openTab, TOP, WORKSPACE } from './tools';

let store: LocalStore;
let list: PageList;

beforeEach(async () => {
  store = await openTab();
  list = await openPageList(store);
});

function createPage(position = TOP as { parentId: string | null; afterId: string | null }) {
  return list.create({ workspaceId: WORKSPACE, position });
}

function rootOrder(): string[] {
  return buildTree(list.getPages()).map((node) => node.page.id);
}

test('a page keeps its place after closing and opening the app', async () => {
  const userId = randomUUID();
  const firstStore = await openTab(userId);
  const firstList = await openPageList(firstStore);
  const pageId = await firstList.create({ workspaceId: WORKSPACE, position: TOP });
  firstList.close();
  firstStore.close();

  const again = await openPageList(await openTab(userId));
  expect(again.getPages().map((page) => page.id)).toEqual([pageId]);
});

test('new pages go first, or after the page you name', async () => {
  const older = await createPage();
  const newer = await createPage();
  const between = await createPage({ parentId: null, afterId: newer });
  expect(rootOrder()).toEqual([newer, between, older]);
});

describe('moving', () => {
  test('a page takes the pages inside it along', async () => {
    const parent = await createPage();
    const child = await createPage({ parentId: parent, afterId: null });
    const target = await createPage();
    expect(await list.move(parent, { parentId: target, afterId: null })).toBe(true);

    const tree = buildTree(list.getPages());
    expect(tree).toHaveLength(1);
    expect(tree[0]?.children[0]?.page.id).toBe(parent);
    expect(tree[0]?.children[0]?.children[0]?.page.id).toBe(child);
  });

  test('a page cannot go inside itself, and nothing is sent to the server', async () => {
    const parent = await createPage();
    const child = await createPage({ parentId: parent, afterId: null });
    const before = await store.db.count('commands');
    expect(await list.move(parent, { parentId: child, afterId: null })).toBe(false);
    expect(await list.move(parent, { parentId: parent, afterId: null })).toBe(false);
    expect(await store.db.count('commands')).toBe(before);
  });

  test('any series of moves keeps every page reachable exactly once', async () => {
    const ids: string[] = [];
    for (let count = 0; count < 6; count += 1) ids.push(await createPage());
    const anyMove = fc.record({
      page: fc.constantFrom(...ids),
      parent: fc.constantFrom(null, ...ids),
      after: fc.constantFrom(null, ...ids),
    });
    const reachable = (nodes: PageNode[]): string[] =>
      nodes.flatMap((node) => [node.page.id, ...reachable(node.children)]);

    await fc.assert(
      fc.property(fc.array(anyMove, { maxLength: 12 }), async (moves) => {
        for (const move of moves) {
          await list.move(move.page, { parentId: move.parent, afterId: move.after });
        }
        expect(reachable(buildTree(list.getPages())).toSorted()).toEqual(ids.toSorted());
      }),
      { numRuns: 30 },
    );
  });
});

test('two pages with the same key, made on two devices, still allow a page between', async () => {
  const first = await createPage();
  const page = await store.db.get('pages', first);
  if (!page) throw new Error('The page was not stored.');
  await store.db.put('pages', { ...page, id: randomUUID() });
  await createPage({ parentId: null, afterId: first });
  expect(rootOrder()).toHaveLength(3);
});

test('undo brings back the page and what was inside, but not what was deleted before', async () => {
  const parent = await createPage();
  const child = await createPage({ parentId: parent, afterId: null });
  const deletedEarlier = await createPage({ parentId: parent, afterId: null });
  await list.delete(deletedEarlier);
  await list.delete(parent);
  expect(list.getPages()).toEqual([]);

  await list.restore(parent);
  expect(
    list
      .getPages()
      .map((page) => page.id)
      .toSorted(),
  ).toEqual([parent, child].toSorted());
});

test('every change leaves a command for the server, in order', async () => {
  const pageId = await createPage();
  await list.delete(pageId);
  await list.restore(pageId);
  const commands = await store.db.getAll('commands');
  expect(commands.map((command) => command.change.type)).toEqual(['create', 'delete', 'restore']);
  expect(new Set(commands.map((command) => command.id)).size).toBe(3);
});

test('a pin is stored with a command, and only once', async () => {
  const pageId = await createPage();
  await list.setPinned(pageId, true);
  await list.setPinned(pageId, true);
  expect(list.getPages()[0]?.isPinned).toBe(true);
  await list.setPinned(pageId, false);
  expect(list.getPages()[0]?.isPinned).toBe(false);
  const changes = (await store.db.getAll('commands')).map(({ change }) => change);
  expect(changes.slice(1)).toEqual([
    { type: 'pin', pageId, isPinned: true },
    { type: 'pin', pageId, isPinned: false },
  ]);
});

test('a deleted page is listed until it is restored', async () => {
  const parent = await createPage();
  await createPage({ parentId: parent, afterId: null });
  await list.delete(parent);
  expect(list.getDeletedPages()).toMatchObject([
    { id: parent, workspaceId: WORKSPACE, deletedAt: 1_000, pagesInside: 1 },
  ]);
  expect(await list.restore(parent)).toBe(true);
  expect(list.getDeletedPages()).toEqual([]);
});

test('another tab sees the change', async () => {
  const userId = randomUUID();
  const here = await openPageList(await openTab(userId));
  const there = await openPageList(await openTab(userId));
  const pageId = await here.create({ workspaceId: WORKSPACE, position: TOP });
  await vi.waitFor(() => expect(there.getPages().map((page) => page.id)).toEqual([pageId]));
});
