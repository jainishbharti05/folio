import { createDatabase, createPool, findNextReminderTime, type DatabasePool } from '@folio/db';
import { attachDatabasePool } from '@vercel/functions';
import { pino } from 'pino';
import { loadConfig } from '../config';
import { createStore } from '../images/create-store';
import { createPushSender } from '../push/push-sender';
import { createJobs } from '../worker/jobs';
import { createBackground } from './background';
import { planWakeUp } from './wake-ups';

export const config = loadConfig(process.env);
export const log = pino({ redact: ['req.headers.cookie', 'req.headers.authorization'] });

/** A connection that stays open keeps the database awake, and its free hours are limited. */
const IDLE_CONNECTION_MS = 5_000;

export function preparePool(pool: DatabasePool): void {
  pool.options.idleTimeoutMillis = IDLE_CONNECTION_MS;
  // Closes what is idle before the function is put to sleep.
  attachDatabasePool(pool);
}

/** For a function that has no server. */
export function openPool(): DatabasePool {
  const pool = createPool(config.databaseUrl, (error) =>
    log.warn({ err: error }, 'A database connection broke while idle'),
  );
  preparePool(pool);
  return pool;
}

/** The jobs that people wait for, and those that only tidy up. */
export function createWork(pool: DatabasePool) {
  const db = createDatabase(pool);
  const sender = config.push && createPushSender(config.push);
  const { prompt, cleanup } = createJobs({ db, sender, store: createStore(config), log });
  const planNext = async () => {
    if (sender) await planWakeUp(await findNextReminderTime(db));
  };
  return {
    prompt: createBackground({ jobs: prompt, planNext, log }),
    all: createBackground({ jobs: [...prompt, ...cleanup], planNext, log }),
  };
}
