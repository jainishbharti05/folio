import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname } from 'node:path';

const DIST = new URL('../../apps/web/dist/', import.meta.url);
const TYPES: Record<string, string> = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
};

export interface AppServer {
  origin: string;
  /** Puts a new version online that shows this title. */
  release: (title: string) => void;
  stop: () => Promise<void>;
}

/** Serves the built app without an API, and can pretend that a new version was released. */
export async function startAppServer(): Promise<AppServer> {
  const html = await readFile(new URL('index.html', DIST), 'utf8');
  let currentHtml = html;

  const readAsset = async (path: string): Promise<Buffer | string> => {
    if (path === '/' || path === '/index.html') return currentHtml;
    const file = await readFile(new URL(`.${path}`, DIST));
    // The service worker names each file with a hash of its content, like a real build.
    return path === '/sw.js' ? file.toString().replace(md5(html), md5(currentHtml)) : file;
  };

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;
    readAsset(path).then(
      (body) => {
        const type = TYPES[path === '/' ? '.html' : extname(path)] ?? 'application/octet-stream';
        response.writeHead(200, { 'content-type': type }).end(body);
      },
      () => response.writeHead(404).end(),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    origin: `http://localhost:${(server.address() as AddressInfo).port}`,
    release: (title) => {
      currentHtml = html.replace('<title>Folio</title>', `<title>${title}</title>`);
    },
    stop: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, 'close');
    },
  };
}

const md5 = (text: string) => createHash('md5').update(text).digest('hex');
