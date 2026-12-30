import type { Page } from '@folio/sync-client';

export type PostGroup = 'changed' | 'draft' | 'published' | 'unpublished';

/** What waits for the author comes first. */
const ORDER: readonly PostGroup[] = ['changed', 'draft', 'published', 'unpublished'];

/** Posts, and notes that were published, by what can be done with them. Empty groups are left out. */
export function groupPosts(pages: readonly Page[]): { group: PostGroup; pages: Page[] }[] {
  const byGroup = Map.groupBy(
    pages.filter(({ kind, post }) => kind === 'post' || post !== null),
    groupOf,
  );
  return ORDER.flatMap((group) => {
    const found = byGroup.get(group);
    return found ? [{ group, pages: found.toSorted((a, b) => newest(b) - newest(a)) }] : [];
  });
}

function groupOf({ post }: Page): PostGroup {
  if (post?.status !== 'published') return post?.status ?? 'draft';
  return post.hasNewerChanges ? 'changed' : 'published';
}

function newest({ post, updatedAt }: Page): number {
  return post?.publishedAt ? Date.parse(post.publishedAt) : updatedAt;
}
