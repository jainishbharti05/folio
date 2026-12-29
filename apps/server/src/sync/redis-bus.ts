import { randomBytes } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import { createClient } from 'redis';
import type { Bus } from './bus';

const ID_BYTES = 8;
const LONGEST_PAUSE_MS = 2_000;
/** Says that a server can send again, so the others look for what it could not tell them. */
const RETURNED = 'server-returned';
const PING_EVERY_MS = 10_000;

/** Redis pub/sub. Redis stores nothing here, so it can stop and start again at any time. */
export function createRedisBus(url: string, log: FastifyBaseLogger): Bus {
  /** In front of each message, because Redis also sends a server its own. */
  const me = randomBytes(ID_BYTES);
  const options = {
    url,
    pingInterval: PING_EVERY_MS,
    socket: { reconnectStrategy: (tries: number) => Math.min(50 * 2 ** tries, LONGEST_PAUSE_MS) },
  };
  // What can't be sent now is old by the time it could be.
  const publisher = createClient({ ...options, disableOfflineQueue: true });
  // A connection that listens can do nothing else.
  const subscriber = createClient(options);
  const listeners: (() => void)[] = [];

  const tellListeners = () => {
    for (const listener of listeners) listener();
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
    tellListeners();
  });
  void subscriber.subscribe(RETURNED, tellListeners).catch(() => undefined);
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
      // Without a connection, the client does this as soon as it has one.
      const subscribing = subscriber.subscribe(channel, receive, true).catch(() => undefined);
      if (subscriber.isReady) await subscribing;
      return () => void subscriber.unsubscribe(channel, receive, true).catch(() => undefined);
    },
    onReturn: (listener) => void listeners.push(listener),
    close: () => {
      isClosed = true;
      for (const client of [publisher, subscriber]) client.destroy();
    },
  };
}
