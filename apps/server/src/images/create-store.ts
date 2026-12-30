import type { Config } from '../config';
import { createBlobStore } from './blob-store';
import { createS3Store, type ObjectStore } from './object-store';

/** Null if no place for files is set up. */
export function createStore({ blobToken, objectStore }: Config): ObjectStore | null {
  if (blobToken) return createBlobStore(blobToken);
  return objectStore && createS3Store(objectStore);
}
