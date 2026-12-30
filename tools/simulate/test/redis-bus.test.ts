import { createRedisBus } from '@folio/server/redis-bus';
import { pino } from 'pino';
import { afterEach, expect, test, vi } from 'vitest';
import { Relay } from '../src/relay';
import { TEST_REDIS_URL } from '../src/test-server';

const closing: (() => void)[] = [];
afterEach(() => {
  for (const close of closing.splice(0).toReversed()) close();
});

async function createBus(url: string) {
  const bus = createRedisBus(url, pino({ level: 'silent' }));
  closing.push(() => bus.close());
  await vi.waitFor(() => expect(bus.isConnected()).toBe(true));
  return bus;
}

test('a channel is heard after a break, also if Redis had not confirmed it yet', async () => {
  const relay = await Relay.to(TEST_REDIS_URL);
  closing.push(() => relay.close());
  const [listening, speaking] = [await createBus(relay.url), await createBus(TEST_REDIS_URL)];
  const [heard, returned] = [vi.fn(), vi.fn()];
  listening.onReturn(returned);

  const subscribing = listening.subscribe('page:1', heard);
  // The question is on its way, and the answer never comes.
  relay.cut();
  await subscribing;
  relay.restore();
  await vi.waitFor(() => expect(returned).toHaveBeenCalled(), 5_000);
  speaking.publish('page:1', Buffer.from('news'));
  await vi.waitFor(() => expect(heard).toHaveBeenCalledWith(Buffer.from('news')));
});
