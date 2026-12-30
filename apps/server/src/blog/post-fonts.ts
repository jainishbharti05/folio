import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FONT_PATH = '/p/fonts';

/** The stylesheets of the two families that the app uses too. */
const FAMILIES = [
  '@fontsource-variable/hanken-grotesk/index.css',
  '@fontsource-variable/hanken-grotesk/wght-italic.css',
  '@fontsource-variable/literata/opsz.css',
  '@fontsource-variable/literata/opsz-italic.css',
];

const folders = new Map<string, string>();

/** Says which file has which letters, so a browser loads only the files that a post needs. */
export const FONT_STYLES = FAMILIES.map((family) => {
  const stylesheet = fileURLToPath(import.meta.resolve(family));
  return readFileSync(stylesheet, 'utf8').replace(
    /url\(\.\/files\/([\w-]+\.woff2)\)/g,
    (_match, name: string) => {
      folders.set(name, join(dirname(stylesheet), 'files'));
      return `url(${FONT_PATH}/${name})`;
    },
  );
}).join('\n');

/** Null if no post uses a font file with this name. */
export async function readFont(name: string): Promise<Buffer | null> {
  const folder = folders.get(name);
  return folder ? readFile(join(folder, name)) : null;
}
