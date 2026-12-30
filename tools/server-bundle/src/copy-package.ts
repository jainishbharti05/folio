import { cp, readFile, realpath, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

interface PackageFile {
  dependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

/** Where a package is that code in `from` would import. Null if it is not installed. */
export async function findPackage(name: string, from: string): Promise<string | null> {
  for (let folder = from; ; folder = dirname(folder)) {
    const candidate = join(folder, 'node_modules', name);
    if (await stat(candidate).catch(() => null)) return realpath(candidate);
    if (folder === dirname(folder)) return null;
  }
}

/** Copies a package with everything it needs, for packages that can't be bundled. */
export async function copyPackage(name: string, from: string, target: string): Promise<void> {
  const source = await findPackage(name, from);
  if (!source) throw new Error(`${name} is not installed.`);
  const file = await readFile(join(source, 'package.json'), 'utf8');
  const { dependencies = {}, optionalDependencies = {} } = JSON.parse(file) as PackageFile;
  await cp(source, join(target, name), {
    recursive: true,
    filter: (path) => path !== join(source, 'node_modules'),
  });
  for (const dependency of Object.keys(dependencies)) {
    await copyPackage(dependency, source, target);
  }
  // Such as builds for other systems, which are not installed here.
  for (const dependency of Object.keys(optionalDependencies)) {
    if (await findPackage(dependency, source)) await copyPackage(dependency, source, target);
  }
}
