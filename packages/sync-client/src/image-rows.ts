import type { LocalStore } from './local-store';
import { listDeletedPageIds } from './page-rows';
import type { StoredImage } from './schema';

/** An image belongs to a page. The same id on another page is a copy of its own. */
export interface ImageKey {
  pageId: string;
  id: string;
}

/** The file as this device has it. */
export interface ImageFile {
  data: ArrayBuffer;
  type: string;
}

export async function saveImage(store: LocalStore, image: StoredImage): Promise<void> {
  await store.db.put('images', image);
}

export async function readImage(store: LocalStore, key: ImageKey): Promise<StoredImage | null> {
  return (await store.db.get('images', [key.pageId, key.id])) ?? null;
}

/** Changes a row if it is still there. The page may have been removed meanwhile. */
export async function changeImage(
  store: LocalStore,
  key: ImageKey,
  change: (image: StoredImage) => StoredImage,
): Promise<void> {
  const transaction = store.db.transaction('images', 'readwrite');
  const image = await transaction.store.get([key.pageId, key.id]);
  if (image) await transaction.store.put(change(image));
  await transaction.done;
}

/** The images that the server doesn't have yet. It takes none for a deleted page. */
export async function listUnsentImages(store: LocalStore): Promise<ImageKey[]> {
  const deleted = await listDeletedPageIds(store);
  const keys = await store.db.getAllKeysFromIndex('images', 'unsent');
  return keys.filter(([pageId]) => !deleted.has(pageId)).map(([pageId, id]) => ({ pageId, id }));
}

/** Makes room. The server has these, and they come back when someone looks at them. */
export async function dropImagesNotSeenSince(store: LocalStore, time: number): Promise<void> {
  const transaction = store.db.transaction('images', 'readwrite');
  const seen = transaction.store.index('seenAt');
  for await (const row of seen.iterate(IDBKeyRange.upperBound(time, true))) {
    if (row.value.unsentIn === undefined) await row.delete();
  }
  await transaction.done;
}
