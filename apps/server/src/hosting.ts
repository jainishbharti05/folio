import type { DatabasePool } from '@folio/db';

/**
 * What differs where the server doesn't run all the time. A plain process needs none of it.
 * See docs/adr/0026-demo-on-vercel.md.
 */
export interface Hosting {
  preparePool?: (pool: DatabasePool) => void;
  /** Sockets are closed after this time, before the host would cut them off. */
  longestConnectionMs?: number;
  /**
   * Called for each socket while its request is handled. The promise ends when the socket is
   * closed and its edits are stored.
   */
  onConnection?: (closed: Promise<void>) => void;
}
