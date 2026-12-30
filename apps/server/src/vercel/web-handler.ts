import type { IncomingMessage, ServerResponse } from 'node:http';
import { buffer } from 'node:stream/consumers';
import { toWebHeaders } from '../api/web-http';

/** Vercel's helpers speak web Request and Response, and a function gets those of Node. */
export function toNodeHandler(handle: (request: Request) => Promise<Response>) {
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const { method = 'GET', url = '/', headers } = request;
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const answer = await handle(
      new Request(new URL(url, 'http://localhost'), {
        method,
        headers: toWebHeaders(headers),
        ...(hasBody && { body: await buffer(request) }),
      }),
    );
    response.writeHead(answer.status, Object.fromEntries(answer.headers));
    response.end(Buffer.from(await answer.arrayBuffer()));
  };
}
