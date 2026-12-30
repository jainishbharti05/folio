import { generateKeyBetween } from 'fractional-indexing';
import type { Page } from './schema';

export interface PageNode {
  page: Page;
  children: PageNode[];
}

/** Where a page goes: under a parent, right after a sibling, or first when `afterId` is null. */
export interface PagePosition {
  parentId: string | null;
  afterId: string | null;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Two devices can choose the same key while offline. The id then decides, the same everywhere. */
function byPosition(a: Page, b: Page): number {
  return compareText(a.sortKey, b.sortKey) || compareText(a.id, b.id);
}

export function childrenOf(pages: readonly Page[], parentId: string | null): Page[] {
  return pages.filter((page) => page.parentId === parentId).toSorted(byPosition);
}

/** A page whose parent isn't among these pages is at the top. A shared page can come without. */
export function buildTree(pages: readonly Page[]): PageNode[] {
  const ids = new Set(pages.map(({ id }) => id));
  const byParent = Map.groupBy(pages, ({ parentId }) =>
    parentId !== null && ids.has(parentId) ? parentId : null,
  );
  const build = (parentId: string | null): PageNode[] =>
    (byParent.get(parentId) ?? [])
      .toSorted(byPosition)
      .map((page) => ({ page, children: build(page.id) }));
  return build(null);
}

/** The page and everything below it. */
export function withDescendants(pages: readonly Page[], pageId: string): Page[] {
  const self = pages.filter((page) => page.id === pageId);
  const below = pages
    .filter((page) => page.parentId === pageId)
    .flatMap((page) => withDescendants(pages, page.id));
  return [...self, ...below];
}

/** A page cannot go inside itself or inside a page below it. */
export function canMoveInto(
  pages: readonly Page[],
  pageId: string,
  parentId: string | null,
): boolean {
  return withDescendants(pages, pageId).every((page) => page.id !== parentId);
}

export function sortKeyAfter(siblings: readonly Page[], afterId: string | null): string {
  const ordered = siblings.toSorted(byPosition);
  const index = afterId === null ? -1 : ordered.findIndex((page) => page.id === afterId);
  const before = ordered[index]?.sortKey ?? null;
  // There is no room between equal keys, so this looks for the next different one.
  const after = ordered.slice(index + 1).find((page) => page.sortKey !== before)?.sortKey ?? null;
  return generateKeyBetween(before, after);
}
