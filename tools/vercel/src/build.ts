import { migrate } from '@folio/db';
import { WAKE_TOPIC } from '@folio/server/vercel/topic';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyPackage, findPackage } from './copy-package';

/** Writes `.vercel/output` as Vercel expects it: vercel.com/docs/build-output-api. */

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SERVER = join(ROOT, 'apps/server');
const OUTPUT = join(ROOT, '.vercel/output');

const FUNCTION = {
  handler: 'index.mjs',
  runtime: 'nodejs24.x',
  launcherType: 'Nodejs',
  shouldAddHelpers: false,
  supportsResponseStreaming: true,
  // The longest that the free plan allows.
  maxDuration: 300,
  environment: { NODE_ENV: 'production' },
};

/** A function with triggers has no public address. */
const FUNCTIONS = {
  web: {},
  regular: { experimentalTriggers: [{ type: 'schedule/v1beta' }] },
  wake: {
    experimentalTriggers: [
      {
        type: 'queue/v2beta',
        topic: WAKE_TOPIC,
        consumer: 'wake',
        maxDeliveries: 5,
        retryAfterSeconds: 60,
      },
    ],
  },
};

const CONFIG = {
  version: 3,
  routes: [
    // Everything with an address of the server. The rest is the app, which knows its own pages.
    { src: '^/(?:api|p|s)(?:/.*)?$', dest: '/web' },
    {
      src: '^/assets/.*$',
      headers: { 'cache-control': 'public, max-age=31536000, immutable' },
      continue: true,
    },
    { handle: 'filesystem' },
    { src: '^/assets/.*$', status: 404 },
    { src: '^/.*$', dest: '/index.html' },
  ],
  schedules: { regular: { schedule: '0 */6 * * *', function: 'regular' } },
};

async function writeFunction(name: string, settings: object): Promise<void> {
  const folder = join(OUTPUT, 'functions', `${name}.func`);
  const packages = join(folder, 'node_modules');
  await build({
    entryPoints: [join(SERVER, `src/vercel/${name}.ts`)],
    outfile: join(folder, 'index.mjs'),
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    // For packages inside the bundle that are not modules yet.
    banner: {
      js: "import { createRequire as folioRequire } from 'node:module'; const require = folioRequire(import.meta.url);",
    },
    external: ['sharp', 'pg-native'],
    logLevel: 'warning',
  });
  await copyPackage('sharp', SERVER, packages);
  await writeFile(
    join(folder, '.vc-config.json'),
    JSON.stringify({ ...FUNCTION, ...settings }, null, 2),
  );
}

/** The files that the server reads to build the pages of posts. */
async function copyPostFiles(): Promise<void> {
  const folder = join(OUTPUT, 'functions/web.func');
  const packages = join(folder, 'node_modules');
  await cp(join(SERVER, 'src/blog/post.css'), join(folder, 'post.css'));
  for (const file of ['package.json', 'src/styles']) {
    const target = join(packages, '@folio/document', file);
    await cp(join(ROOT, 'packages/document', file), target, { recursive: true });
  }
  for (const name of ['@fontsource-variable/hanken-grotesk', '@fontsource-variable/literata']) {
    const source = await findPackage(name, SERVER);
    if (!source) throw new Error(`${name} is not installed.`);
    await cp(source, join(packages, name), { recursive: true });
  }
}

await rm(OUTPUT, { recursive: true, force: true });
await mkdir(OUTPUT, { recursive: true });
execFileSync('pnpm', ['--filter', '@folio/web', 'build'], { cwd: ROOT, stdio: 'inherit' });
await cp(join(ROOT, 'apps/web/dist'), join(OUTPUT, 'static'), { recursive: true });
for (const [name, settings] of Object.entries(FUNCTIONS)) await writeFunction(name, settings);
await copyPostFiles();
await writeFile(join(OUTPUT, 'config.json'), JSON.stringify(CONFIG, null, 2));

if (process.env['VERCEL_ENV'] === 'production') {
  // Migrations lock the database for a session, which a pooled connection doesn't have.
  const databaseUrl = process.env['DATABASE_URL_UNPOOLED'] ?? process.env['DATABASE_URL'];
  if (!databaseUrl) throw new Error('DATABASE_URL is not set, so there is no database yet.');
  const applied = await migrate(databaseUrl);
  console.log(applied.length > 0 ? `Applied: ${applied.join(', ')}` : 'Nothing to apply.');
}
