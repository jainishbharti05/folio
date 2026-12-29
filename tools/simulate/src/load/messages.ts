import type { Person } from '../server-client';

/** What the main thread gives each thread of clients. */
export interface ClientsJob {
  /** One for each server. The clients take turns. */
  ports: number[];
  pageId: string;
  people: Person[];
  /** Numbers of the clients this thread runs. They are unique across all threads. */
  clients: number[];
  /** The first `offlineClients` clients lose their connection from time to time. */
  offlineClients: number;
  seconds: number;
}

/** An edit is known by its author and the author's Yjs clock right after it. */
export interface Edit {
  author: number;
  clock: number;
  at: number;
}

export interface Receipt extends Edit {
  client: number;
}

export interface OfflinePeriod {
  client: number;
  from: number;
  to: number;
}

export interface Activity {
  /** Which Yjs author each client is. */
  authors: { client: number; author: number }[];
  edits: Edit[];
  receipts: Receipt[];
  offline: OfflinePeriod[];
  /** How much of the time each thread of clients was working, from 0 to 1. */
  threadLoads: number[];
  bytesReceived: number;
  bytesSent: number;
}

export type ToClients = { type: 'type' } | { type: 'compare' } | { type: 'finish' };

export type FromClients =
  | { type: 'ready' }
  | { type: 'stopped' }
  | { type: 'digests'; digests: string[]; unsent: number }
  | { type: 'activity'; activity: Activity };

export interface ServerUsage {
  cpuSeconds: number;
  peakMemoryMb: number;
}

export type ToServer = 'usage' | 'stop';
export type FromServer = { type: 'listening'; port: number } | ({ type: 'usage' } & ServerUsage);

/** Milliseconds on one clock for all threads of this process, finer than Date.now(). */
export function now(): number {
  return performance.timeOrigin + performance.now();
}
