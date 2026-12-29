import { mkdir, writeFile } from 'node:fs/promises';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createTestDatabase } from '@folio/db/testing';
import { z } from 'zod';
import { measureStorage } from './load/measure-storage';
import { runLoad } from './load/run-load';

const RESULTS = new URL('../results/', import.meta.url);

const HELP = `
pnpm sim --clients 50 --seconds 60 --offline 0.2   many people type into one page
pnpm sim --storage --words 5000                    a page before and after compaction
`;

const optionsSchema = z.object({
  clients: z.coerce.number().int().min(2),
  seconds: z.coerce.number().positive(),
  offline: z.coerce.number().min(0).max(1),
  words: z.coerce.number().int().positive(),
  storage: z.boolean(),
  help: z.boolean(),
});

const { values } = parseArgs({
  options: {
    clients: { type: 'string', default: '50' },
    seconds: { type: 'string', default: '60' },
    offline: { type: 'string', default: '0.2' },
    words: { type: 'string', default: '5000' },
    storage: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
const { storage, words, help, ...load } = optionsSchema.parse(values);

if (help) {
  console.log(HELP);
} else {
  const database = await createTestDatabase();
  try {
    const result = storage ? await measureStorage(database, words) : await runLoad(database, load);
    await report(storage ? 'storage' : 'load', result);
  } finally {
    await database.drop();
  }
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
