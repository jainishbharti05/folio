import { BlobNotFoundError, del, get, put } from '@vercel/blob';
import { buffer } from 'node:stream/consumers';
import type { ObjectStore } from './object-store';

const TIMEOUT_MS = 10_000;

/** Vercel Blob. The store has to be a private one, so files go past the API here too. */
export function createBlobStore(token: string): ObjectStore {
  const options = () => ({ token, abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
  return {
    put: async (name, body, type) => {
      await put(name, Buffer.from(body), {
        ...options(),
        access: 'private',
        contentType: type,
        allowOverwrite: true,
      });
    },
    get: async (name) => {
      const file = await get(name, { ...options(), access: 'private' });
      return file?.stream ? buffer(file.stream) : null;
    },
    delete: async (name) => {
      try {
        await del(name, options());
      } catch (error) {
        if (!(error instanceof BlobNotFoundError)) throw error;
      }
    },
  };
}
