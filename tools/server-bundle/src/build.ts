import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { bundle, copyPostFiles, copySharp, ROOT } from './server-bundle';

/** Writes what the server image runs, see infra/Dockerfile. */
const OUTPUT = join(ROOT, 'dist');
const SERVER = join(OUTPUT, 'server');

await rm(OUTPUT, { recursive: true, force: true });
await bundle('apps/server/src/main.ts', join(SERVER, 'main.mjs'));
await bundle('apps/server/src/worker.ts', join(SERVER, 'worker.mjs'));
await bundle('packages/db/src/migrate-cli.ts', join(SERVER, 'migrate.mjs'));
await copySharp(SERVER);
await copyPostFiles(SERVER);
// Where migrate.mjs looks for them, one folder up from itself.
await cp(join(ROOT, 'packages/db/migrations'), join(OUTPUT, 'migrations'), { recursive: true });
