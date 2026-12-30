import type { DatabasePool } from '@folio/db';
import { waitUntil } from '@vercel/functions';
import type { FastifyRequest } from 'fastify';
import { withoutSecret } from '../api/shared-note-routes';
import { createApp } from '../app';
import { config, createWork, log, preparePool } from './setup';

/** A function ends after 300 seconds. The rest is for storing edits and the last jobs. */
const LONGEST_CONNECTION_MS = 280_000;

let work: ReturnType<typeof createWork> | undefined;

const app = createApp(
  config,
  {
    loggerInstance: log.child(
      {},
      {
        serializers: {
          req: ({ method, url, ip }: FastifyRequest) => ({ method, url: withoutSecret(url), ip }),
        },
      },
    ),
  },
  {
    preparePool: (pool: DatabasePool) => {
      preparePool(pool);
      work = createWork(pool);
    },
    longestConnectionMs: LONGEST_CONNECTION_MS,
    // Without `waitUntil` the function could stop as soon as the socket is closed.
    onConnection: (closed) => waitUntil(work?.prompt.accompany(closed) ?? closed),
  },
);
await app.ready();

/** Vercel hands requests and WebSockets to the server that a function exports. */
export default app.server;
