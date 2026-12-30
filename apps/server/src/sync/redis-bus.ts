import { randomBytes } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { createClient } from 'redis';
import type { Bus } from './bus';

const ID_BYTES = 8;
const LONGEST_PAUSE_MS = 2_000;
/** Says that a server can send again, so the others look for what it could not tell them. */
const RETURNED = 'server-returned';
const PING_EVERY_MS = 10_000;
/** Finds connections that died without a word, for example while a function slept. */
const SILENT_FOR_MS = 25_000;

/** Redis pub/sub. Redis stores nothing here, so it can stop and start again at any time. */
export function createRedisBus(url: string, log: FastifyBaseLogger): Bus {
  /** In front of each message, because Redis also sends a server its own. */
  const me = randomBytes(ID_BYTES);
  const options = {
    url,
    pingInterval: PING_EVERY_MS,
    socket: {
      socketTimeout: SILENT_FOR_MS,
      reconnectStrategy: (tries: number) => Math.min(50 * 2 ** tries, LONGEST_PAUSE_MS),
    },
  };
  // What can't be sent now is old by the time it could be.
  const publisher = createClient({ ...options, disableOfflineQueue: true });
  // A connection that listens can do nothing else.
  const subscriber = createClient(options);
  const listeners: (() => void)[] = [];

  const tellListeners = () => {
    for (const listener of listeners) listener();
  };

  /** The client keeps a subscription over a lost connection only once Redis has confirmed it. */
  const unconfirmed = new Set<() => Promise<void>>();
  /** Listens from now on, or as soon as there is a connection. Returns how to stop. */
  const listen = (channel: string, receive: (message: Buffer) => void) => {
    const attempt = async () => {
      unconfirmed.delete(attempt);
      try {
        await subscriber.subscribe(channel, receive, true);
      } catch {
        if (!isStopped) unconfirmed.add(attempt);
      }
    };
    let isStopped = false;
    const stop = () => {
      isStopped = true;
      unconfirmed.delete(attempt);
      void subscriber.unsubscribe(channel, receive, true).catch(() => undefined);
    };
    return { confirmed: attempt(), stop };
  };

  let isLost = false;
  let isClosed = false;
  subscriber.on('error', (error: Error) => {
    if (isLost || isClosed) return;
    isLost = true;
    log.warn({ err: error }, 'Redis is gone. Edits from other servers arrive later');
  });
  subscriber.on('ready', () => {
    if (!isLost) return;
    isLost = false;
    log.info('Redis is back');
    // What is told before a subscription counts is lost, so looking for it comes after.
    void Promise.all([...unconfirmed].map((attempt) => attempt())).then(tellListeners);
  });
  void listen(RETURNED, tellListeners);
  // The two connections break and return each in their own time.
  let couldNotSend = false;
  publisher.on('error', () => (couldNotSend = true));
  publisher.on('ready', () => {
    if (couldNotSend) publisher.publish(RETURNED, '').catch(() => undefined);
    couldNotSend = false;
  });
  for (const client of [publisher, subscriber]) client.connect().catch(() => undefined);

  return {
    hasOthers: true,
    isConnected: () => subscriber.isReady,
    publish: (channel, message) => {
      if (!publisher.isReady) return;
      publisher.publish(channel, Buffer.concat([me, message])).catch(() => undefined);
    },
    subscribe: async (channel, listener) => {
      const receive = (message: Buffer) => {
        if (message.subarray(0, ID_BYTES).equals(me)) return;
        try {
          listener(message.subarray(ID_BYTES));
        } catch (error) {
          log.warn({ err: error, channel }, 'News from another server could not be used');
        }
      };
      const { confirmed, stop } = listen(channel, receive);
      if (subscriber.isReady) await confirmed;
      return stop;
    },
    onReturn: (listener) => void listeners.push(listener),
    close: () => {
      isClosed = true;
      for (const client of [publisher, subscriber]) client.destroy();
    },
  };
}
