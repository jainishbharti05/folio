import type { LocalStore } from './local-store';

/** The pages that are only here in case someone restores them. */
export async function listDeletedPageIds(store: LocalStore): Promise<ReadonlySet<string>> {
  const pages = await store.db.getAll('pages');
  return new Set(pages.filter(({ deletedWith }) => deletedWith).map(({ id }) => id));
}
