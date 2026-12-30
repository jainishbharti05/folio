import { createPool } from '@folio/db';
import { createBlobStore } from '@folio/server/blob-store';
import { loadConfig } from '@folio/server/config';
import { createS3Store } from '@folio/server/object-store';
import { checkSameMigrations, countRows, listTables, replaceDatabase } from './copy-database';
import { copyFiles, listFiles } from './copy-files';

/** Replaces what is on the live site with what is on this computer. See README.md. */

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Put it in .env.live.`);
  return value;
}

const local = loadConfig(process.env);
if (!local.objectStore) throw new Error('The S3 settings are missing in .env.');
const live = {
  databaseUrl: setting('LIVE_DATABASE_URL'),
  blobToken: setting('LIVE_BLOB_TOKEN'),
  origin: new URL(setting('LIVE_ORIGIN')).origin,
};

const stop = (error: Error) => {
  throw error;
};
const pools = [createPool(local.databaseUrl, stop), createPool(live.databaseUrl, stop)] as const;
const [from, to] = await Promise.all([pools[0].connect(), pools[1].connect()]);
try {
  // Everything as it is at this moment, even if someone writes a note meanwhile.
  await from.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await checkSameMigrations(from, to);
  const names = await listFiles(from);
  const compare = async () => {
    const rows: Record<string, { here: number; live: number }> = {};
    for (const table of await listTables(from)) {
      rows[table] = { here: await countRows(from, table), live: await countRows(to, table) };
    }
    console.table(rows);
  };
  await compare();
  console.log(`${names.length} files of images and posts.`);

  if (process.argv.includes('--replace')) {
    // Files first. Without their rows they do no harm, and the site stays as it is until then.
    const store = createS3Store(local.objectStore);
    const missing = await copyFiles(names, store, createBlobStore(live.blobToken), live.origin);
    if (missing.length > 0) console.warn('Missing here, so not copied:', missing);
    await replaceDatabase(from, to);
    console.log('Copied. The live site now has:');
    await compare();
  } else {
    console.log('Nothing was changed. Add --replace to replace everything on the live site.');
  }
} finally {
  from.release();
  to.release();
  await Promise.all(pools.map((pool) => pool.end()));
}
