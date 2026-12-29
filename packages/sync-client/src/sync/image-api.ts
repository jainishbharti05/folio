import { imagePath, isImageType } from '@folio/protocol';
import { SignedOut, type ServerApi } from './server-api';

/** Answers that stay the same however often the file is sent. */
const FINAL = new Set([400, 403, 404, 409, 413, 415, 422]);

/** The two image requests, for anything that can fetch from the server. */
export function createImageApi(
  send: (path: string, init?: RequestInit) => Promise<Response>,
): Pick<ServerApi, 'uploadImage' | 'downloadImage'> {
  return {
    uploadImage: async ({ pageId, id }, { data, type }) => {
      if (!isImageType(type)) return 'refused';
      const headers = { 'content-type': type };
      const response = await send(imagePath(pageId, id), { method: 'PUT', headers, body: data });
      if (response.ok) return 'stored';
      if (FINAL.has(response.status)) return 'refused';
      throw unexpected(response);
    },
    downloadImage: async ({ pageId, id }) => {
      const response = await send(imagePath(pageId, id));
      if (response.status === 404) return null;
      if (!response.ok) throw unexpected(response);
      const type = response.headers.get('content-type') ?? '';
      return { data: await response.arrayBuffer(), type };
    },
  };
}

function unexpected(response: Response): Error {
  if (response.status === 401) return new SignedOut();
  return new Error(`The server answered ${response.status}.`);
}
