import { createDatabase, createPool } from '@folio/db';
import { pino } from 'pino';
import { loadConfig } from './config';
import { compactPages } from './worker/compaction-job';
import { runRegularly } from './worker/run-regularly';

/** A process of its own, because merging documents takes CPU time that typing would feel. */
const COMPACT_EVERY_MS = 10_000;

const config = loadConfig(process.env);
const log = pino({ name: 'worker' });
const pool = createPool(config.databaseUrl, (error) =>
  log.warn({ err: error }, 'A database connection broke while idle'),
);
const db = createDatabase(pool);

const stopCompaction = runRegularly(
  () => compactPages(db, log),
  COMPACT_EVERY_MS,
  (error) => log.error({ err: error }, 'Compaction failed and will be tried again'),
);
log.info('The worker is running');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void stopCompaction().then(() => pool.end()));
}
