import { createServer, type Server } from 'node:http';
import { buffer } from 'node:stream/consumers';

/** Stands in for the push services of browsers. POST delivers to a device, GET lists what came. */
export function createPushService(): Server {
  const inboxes = new Map<string, string[]>();
  return createServer((request, response) => {
    const inbox = inboxes.get(request.url ?? '') ?? [];
    if (request.method === 'GET') {
      response.end(JSON.stringify(inbox));
      return;
    }
    void buffer(request).then((body) => {
      inboxes.set(request.url ?? '', [...inbox, body.toString('base64')]);
      response.writeHead(201).end();
    });
  });
}
