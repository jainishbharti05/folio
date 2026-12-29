import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { compactPages } from '@folio/server/worker';
import type { TestDatabase } from '@folio/db/testing';
import { pino } from 'pino';
import { Relay } from '../relay';
import { measureDelivery, mergeActivity, percentile } from './delivery';
import { digest } from './digest';
import type { Activity, ClientsJob, FromClients, ToClients } from './messages';
import { ServerInProcess } from './server-in-process';
import { createSharedPage, readStoredPage } from './shared-page';

const THREADS = 4;
const COMPARE_EVERY_MS = 250;
const GIVE_UP_AFTER_MS = 30_000;
const COMPACT_EVERY_MS = 10_000;

export interface LoadOptions {
  clients: number;
  seconds: number;
  /** Share of clients, from 0 to 1, that lose their connection from time to time. */
  offline: number;
  servers: number;
  /** Seconds in the middle of the run without Redis. */
  redisOutage: number;
  redisUrl: string;
}

export async function runLoad(database: TestDatabase, { redisUrl, ...options }: LoadOptions) {
  const redis = options.servers > 1 ? await Relay.to(redisUrl) : null;
  const servers = await Promise.all(
    numbers(options.servers).map(() => ServerInProcess.start(database.url, redis?.url ?? null)),
  );
  const [server] = servers;
  if (!server) throw new Error('There has to be a server.');
  const { pageId, people } = await createSharedPage(server, database);
  const threadCount = Math.min(THREADS, options.clients);
  const threads = Array.from(
    { length: threadCount },
    (_, thread) =>
      new Clients({
        ports: servers.map((each) => each.getPort()),
        pageId,
        people,
        clients: numbers(options.clients).filter((client) => client % threadCount === thread),
        offlineClients: Math.round(options.clients * options.offline),
        seconds: options.seconds,
      }),
  );
  await Promise.all(threads.map((thread) => thread.waitFor('ready')));

  const stopCompacting = compactRegularly(database);
  const before = await Promise.all(servers.map((each) => each.getUsage()));
  const outage = redis && takeAway(redis, options);
  await Promise.all(threads.map((thread) => thread.ask({ type: 'type' }, 'stopped')));
  await outage;
  const after = await Promise.all(servers.map((each) => each.getUsage()));
  const digests = await waitUntilEqual(threads);
  await stopCompacting();
  const parts = await Promise.all(
    threads.map((thread) => thread.ask({ type: 'finish' }, 'activity')),
  );
  const stored = digest(await readStoredPage(database, pageId));
  await Promise.all(servers.map((each) => each.stop()));
  redis?.close();

  const activity = mergeActivity(parts.map((part) => part.activity));
  return {
    ...options,
    ...summarizeActivity(activity),
    allClientsEqual: new Set(digests).size === 1,
    serverCopyEqual: digests[0] === stored,
    usage: after.map(({ cpuSeconds, peakMemoryMb }, index) => ({
      cpuPercentOfOneCore: round(
        ((cpuSeconds - (before[index]?.cpuSeconds ?? 0)) / options.seconds) * 100,
      ),
      peakMemoryMb: Math.round(peakMemoryMb),
    })),
  };
}

/** Without Redis for a while, in the middle of the run. */
async function takeAway(redis: Relay, { seconds, redisOutage }: Omit<LoadOptions, 'redisUrl'>) {
  if (redisOutage === 0) return;
  await wait(((seconds - redisOutage) / 2) * 1000);
  redis.cut();
  await wait(redisOutage * 1000);
  redis.restore();
}

function summarizeActivity(activity: Activity) {
  const { edits, lost, toEveryone, settledAfter } = measureDelivery(activity);
  const at = (share: number) => round(percentile(toEveryone, share) ?? 0);
  return {
    edits,
    editsLost: lost,
    offlinePeriods: activity.offline.length,
    editToEveryoneMs: { p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) },
    settledAfterMs: round(settledAfter),
    clientThreadsBusyPercent: activity.threadLoads.map((share) => Math.round(share * 100)),
    clientMbReceived: round(activity.bytesReceived / 1e6),
    clientMbSent: round(activity.bytesSent / 1e6),
  };
}

async function waitUntilEqual(threads: Clients[]): Promise<string[]> {
  const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
  for (;;) {
    const answers = await Promise.all(
      threads.map((thread) => thread.ask({ type: 'compare' }, 'digests')),
    );
    const digests = answers.flatMap((answer) => answer.digests);
    const isDone = new Set(digests).size === 1 && answers.every(({ unsent }) => unsent === 0);
    if (isDone || Date.now() > giveUpAt) return digests;
    await wait(COMPARE_EVERY_MS);
  }
}

/** The worker runs beside the server in real life, so it does here too. */
function compactRegularly({ db }: TestDatabase): () => Promise<void> {
  const log = pino({ name: 'compaction', level: 'error' });
  const stop = new AbortController();
  const running = (async () => {
    while (!stop.signal.aborted) {
      await compactPages(db, log);
      await wait(COMPACT_EVERY_MS, null, { signal: stop.signal }).catch(() => undefined);
    }
  })();
  return async () => {
    stop.abort();
    await running;
  };
}

type Answer<Type> = Extract<FromClients, { type: Type }>;

class Clients {
  readonly #worker: Worker;

  constructor(job: ClientsJob) {
    this.#worker = new Worker(new URL('clients-thread.ts', import.meta.url), { workerData: job });
  }

  ask<Type extends FromClients['type']>(message: ToClients, type: Type): Promise<Answer<Type>> {
    const answer = this.waitFor(type);
    this.#worker.postMessage(message);
    return answer;
  }

  /** An error in the thread rejects this too. */
  async waitFor<Type extends FromClients['type']>(type: Type): Promise<Answer<Type>> {
    const [message] = (await once(this.#worker, 'message')) as [FromClients];
    if (message.type !== type) throw new Error(`Expected "${type}" but got "${message.type}".`);
    return message as Answer<Type>;
  }
}

const numbers = (count: number) => Array.from({ length: count }, (_, index) => index);
const round = (value: number) => Math.round(value * 10) / 10;
