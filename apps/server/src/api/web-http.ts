import type { IncomingHttpHeaders } from 'node:http';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Better Auth speaks web Request and Response. These translate to and from Fastify. */

export function toWebHeaders(headers: IncomingHttpHeaders): Headers {
  const result = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (value === undefined) continue;
    for (const item of Array.isArray(value) ? value : [value]) result.append(name, item);
  }
  return result;
}

export function toWebRequest(request: FastifyRequest, origin: string): Request {
  const hasBody = request.body !== undefined && request.body !== null;
  return new Request(new URL(request.url, origin), {
    method: request.method,
    headers: toWebHeaders(request.headers),
    ...(hasBody && { body: JSON.stringify(request.body) }),
  });
}

export async function sendWebResponse(reply: FastifyReply, response: Response): Promise<void> {
  reply.code(response.status);
  // A Headers object yields each Set-Cookie on its own, and Fastify keeps them all.
  for (const [name, value] of response.headers) void reply.header(name, value);
  await reply.send(response.body ? await response.text() : null);
}
