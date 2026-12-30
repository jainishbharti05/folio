import { createDatabase, createPool } from '@folio/db';
import { pino } from 'pino';
import { loadConfig } from './config';
import { createStore } from './images/create-store';
import { createPushSender } from './push/push-sender';
import { createJobs } from './worker/jobs';
import { runRegularly } from './worker/run-regularly';

/** A process of its own, because merging documents takes CPU time that typing would feel. */
const config = loadConfig(process.env);
const log = pino({ name: 'worker' });
const pool = createPool(config.databaseUrl, (error) =>
  log.warn({ err: error }, 'A database connection broke while idle'),
);
if (!config.push) log.warn('Reminders are off, because the VAPID settings are missing');

const { prompt, cleanup } = createJobs({
  db: createDatabase(pool),
  sender: config.push && createPushSender(config.push),
  store: createStore(config),
  log,
});
const stopJobs = [...prompt, ...cleanup].map(({ name, everyMs, run }) =>
  runRegularly(run, everyMs, (error) =>
    log.error({ err: error, job: name }, 'A job failed and will run again'),
  ),
);
log.info('The worker is running');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(
    signal,
    () => void Promise.all(stopJobs.map((stop) => stop())).then(() => pool.end()),
  );
}
