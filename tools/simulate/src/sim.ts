import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createTestDatabase } from '@folio/db/testing';
import { z } from 'zod';
import { measureStorage } from './load/measure-storage';
import { runLoad } from './load/run-load';
import { TEST_REDIS_URL } from './test-server';

const RESULTS = new URL('../results/', import.meta.url);

const HELP = `
pnpm sim --clients 50 --seconds 60 --offline 0.2   many people type into one page
pnpm sim --servers 2 --redis-outage 15             the same on two servers, a while without Redis
pnpm sim --storage --words 5000                    a page before and after compaction
`;

const optionsSchema = z.object({
  clients: z.coerce.number().int().min(2),
  seconds: z.coerce.number().positive(),
  offline: z.coerce.number().min(0).max(1),
  servers: z.coerce.number().int().min(1).max(4),
  'redis-outage': z.coerce.number().min(0),
  words: z.coerce.number().int().positive(),
  storage: z.boolean(),
  help: z.boolean(),
});

const { values } = parseArgs({
  options: {
    clients: { type: 'string', default: '50' },
    seconds: { type: 'string', default: '60' },
    offline: { type: 'string', default: '0.2' },
    servers: { type: 'string', default: '1' },
    'redis-outage': { type: 'string', default: '0' },
    words: { type: 'string', default: '5000' },
    storage: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
const { storage, words, help, 'redis-outage': redisOutage, ...rest } = optionsSchema.parse(values);
const load = { ...rest, redisOutage, redisUrl: TEST_REDIS_URL };

if (help) {
  console.log(HELP);
} else {
  const database = await createTestDatabase();
  try {
    const result = storage ? await measureStorage(database, words) : await runLoad(database, load);
    await report(resultName(), result);
  } finally {
    await database.drop();
  }
}

function resultName(): string {
  if (storage) return 'storage';
  return load.servers > 1 ? 'load-two-servers' : 'load';
}

async function report(name: string, result: object): Promise<void> {
  const machine = `${cpus()[0]?.model ?? 'unknown'}, ${cpus().length} cores, Node ${process.version}`;
  const text = JSON.stringify(
    { measuredAt: new Date().toISOString(), machine, ...result },
    null,
    2,
  );
  const file = new URL(`${name}.json`, RESULTS);
  await mkdir(RESULTS, { recursive: true });
  await writeFile(file, `${text}\n`);
  console.log(`${text}\n\nSaved to ${fileURLToPath(file)}`);
  // A run that loses edits is a failure.
  if ('editsLost' in result && result.editsLost !== 0) process.exitCode = 1;
  if ('allClientsEqual' in result && !result.allClientsEqual) process.exitCode = 1;
}
