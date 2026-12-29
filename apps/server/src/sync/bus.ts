/**
 * Fast news between servers. It may lose messages, so nothing depends on it: what counts is
 * read again from Postgres (docs/adr/0006).
 */
export interface Bus {
  /** False if this server is the only one. Then there is nothing to catch up on. */
  readonly hasOthers: boolean;
  isConnected: () => boolean;
  /** To every other server that listens to the channel. */
  publish: (channel: string, message: Uint8Array) => void;
  /** Waits until messages arrive, but not for a lost connection. */
  subscribe: (channel: string, listener: (message: Uint8Array) => void) => Promise<() => void>;
  /** Runs each time the connection is back, when messages may be missing. */
  onReturn: (listener: () => void) => void;
  close: () => void;
}

export const ONE_SERVER: Bus = {
  hasOthers: false,
  isConnected: () => true,
  publish: () => undefined,
  subscribe: () => Promise.resolve(() => undefined),
  onReturn: () => undefined,
  close: () => undefined,
};
