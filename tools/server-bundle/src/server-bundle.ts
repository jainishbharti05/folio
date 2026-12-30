import { build } from 'esbuild';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyPackage, findPackage } from './copy-package';

/** Makes files that run with plain Node, without the rest of the repository. */

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const SERVER = join(ROOT, 'apps/server');

/** Puts a file of the repository and all it imports into one file. */
export async function bundle(entryPoint: string, outfile: string): Promise<void> {
  await build({
    entryPoints: [join(ROOT, entryPoint)],
    outfile,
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
}

/** Converts images. It has a part for each system, so it can't be inside the bundle. */
export async function copySharp(folder: string): Promise<void> {
  await copyPackage('sharp', SERVER, join(folder, 'node_modules'));
}

/** The files that the server reads to build the pages of posts. */
export async function copyPostFiles(folder: string): Promise<void> {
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
