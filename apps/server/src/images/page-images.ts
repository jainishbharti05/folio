import { createHash } from 'node:crypto';
import { findImage, saveImage, type Database, type ImageKey } from '@folio/db';
import { IMAGE_WIDTHS, type ImageSize } from '@folio/protocol';
import { convertImage } from './convert-image';
import type { ObjectStore } from './object-store';

export const STORED_TYPE = 'image/webp';
export const IMAGE_SIZES = Object.keys(IMAGE_WIDTHS) as ImageSize[];

/** Converting takes a few hundred megabytes for the largest photos, so only two at a time. */
const convert = limit(2, convertImage);

/** Stores an image once. False if the page has another one with this id. */
export async function addImage(
  db: Database,
  store: ObjectStore,
  { file, uploadedBy, ...key }: ImageKey & { uploadedBy: string; file: Buffer },
): Promise<boolean> {
  const sha256 = createHash('sha256').update(file).digest();
  const known = await findImage(db, key.pageId, key.id);
  if (known) return known.equals(sha256);

  const { files, width, height } = await convert(file);
  // The row comes last. A file without a row does no harm, a row without its files would.
  for (const size of IMAGE_SIZES)
    await store.put(imageFileName(key, size), files[size], STORED_TYPE);
  const byteSize = IMAGE_SIZES.reduce((sum, size) => sum + files[size].length, 0);
  await saveImage(db, { ...key, uploadedBy, sha256, width, height, byteSize });
  return true;
}

/** Null if it was not uploaded yet, or is deleted. */
export async function readImage(
  db: Database,
  store: ObjectStore,
  key: ImageKey,
  size: ImageSize,
): Promise<Buffer | null> {
  const isStored = (await findImage(db, key.pageId, key.id)) !== null;
  return isStored ? store.get(imageFileName(key, size)) : null;
}

/** A post has files of its own, so it stays the same when the note changes. */
export async function copyImage(
  store: ObjectStore,
  key: ImageKey,
  size: ImageSize,
  to: string,
): Promise<void> {
  const file = await store.get(imageFileName(key, size));
  if (!file) throw new Error(`The file of image ${key.id} is missing.`);
  await store.put(to, new Uint8Array(file), STORED_TYPE);
}

export async function deleteImageFiles(store: ObjectStore, key: ImageKey): Promise<void> {
  for (const size of IMAGE_SIZES) await store.delete(imageFileName(key, size));
}

export function imageFileName({ pageId, id }: ImageKey, size: ImageSize): string {
  return `images/${pageId}/${id}/${size}.webp`;
}

/** At most `count` calls of `work` run at once. The others wait for their turn. */
function limit<Input, Output>(
  count: number,
  work: (input: Input) => Promise<Output>,
): (input: Input) => Promise<Output> {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async (input) => {
    if (running >= count) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await work(input);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
