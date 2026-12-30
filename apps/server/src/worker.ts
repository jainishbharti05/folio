import { createDatabase, createPool } from '@folio/db';
import { pino } from 'pino';
import { loadConfig } from './config';
import { createS3Store } from './images/object-store';
import { createPushSender } from './push/push-sender';
import {
  compactPages,
  createPageProjection,
  deleteExpiredPages,
  deleteExpiredPosts,
  deleteUnusedImages,
  sendReminders,
} from './worker/index';
import { runRegularly } from './worker/run-regularly';

/** A process of its own, because merging documents takes CPU time that typing would feel. */
const COMPACT_EVERY_MS = 10_000;
const PROJECT_EVERY_MS = 1_000;
const SEND_EVERY_MS = 5_000;
const CLEAN_UP_POSTS_EVERY_MS = 30_000;
const CLEAN_UP_EVERY_MS = 60 * 60_000;

const config = loadConfig(process.env);
const log = pino({ name: 'worker' });
const pool = createPool(config.databaseUrl, (error) =>
  log.warn({ err: error }, 'A database connection broke while idle'),
);
const db = createDatabase(pool);

const start = (name: string, job: () => Promise<void>, pauseMs: number) =>
  runRegularly(job, pauseMs, (error) =>
    log.error({ err: error, job: name }, 'A job failed and will run again'),
  );

const jobs = [
  start('compaction', () => compactPages(db, log), COMPACT_EVERY_MS),
  start('pages', createPageProjection(db, log), PROJECT_EVERY_MS),
];
if (config.push) {
  const sender = createPushSender(config.push);
  jobs.push(start('reminders', () => sendReminders(db, sender, log), SEND_EVERY_MS));
} else {
  log.warn('Reminders are off, because the VAPID settings are missing');
}
if (config.objectStore) {
  const store = createS3Store(config.objectStore);
  jobs.push(start('images', () => deleteUnusedImages(db, store, log), CLEAN_UP_EVERY_MS));
  jobs.push(start('deleted pages', () => deleteExpiredPages(db, store, log), CLEAN_UP_EVERY_MS));
  jobs.push(start('posts', () => deleteExpiredPosts(db, store, log), CLEAN_UP_POSTS_EVERY_MS));
}
log.info('The worker is running');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void Promise.all(jobs.map((stop) => stop())).then(() => pool.end()));
}
