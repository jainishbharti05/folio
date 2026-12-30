import type { DatabasePool } from '@folio/db';
import type { ObjectStore } from '@folio/server/object-store';
import { IMAGE_SIZES, imageFileName } from '@folio/server/page-images';

const AT_ONCE = 4;
const TYPES: Record<string, string> = { webp: 'image/webp', html: 'text/html; charset=utf-8' };

/** Posts name their own address, for link previews and search engines. */
const LOCAL_POST_ADDRESS = /http:\/\/localhost:\d+(?=\/p\/)/g;

/** Every file that the database knows. */
export async function listFiles(client: Pick<DatabasePool, 'query'>): Promise<string[]> {
  const images = await client.query<{ pageId: string; id: string }>(
    'SELECT page_id AS "pageId", id FROM images',
  );
  const posts = await client.query<{ name: string }>(
    'SELECT unnest(files) AS name FROM post_revisions',
  );
  return [
    ...images.rows.flatMap((key) => IMAGE_SIZES.map((size) => imageFileName(key, size))),
    ...posts.rows.map(({ name }) => name),
  ];
}

/** Returns the names of files that are missing here. */
export async function copyFiles(
  names: readonly string[],
  from: ObjectStore,
  to: ObjectStore,
  origin: string,
): Promise<string[]> {
  const waiting = [...names];
  const missing: string[] = [];
  const work = async () => {
    for (let name = waiting.shift(); name !== undefined; name = waiting.shift()) {
      const file = await from.get(name);
      if (!file) {
        missing.push(name);
        continue;
      }
      const ending = name.slice(name.lastIndexOf('.') + 1);
      const type = TYPES[ending];
      if (!type) throw new Error(`${name} is of an unknown type.`);
      const body =
        ending === 'html'
          ? Buffer.from(file.toString('utf8').replace(LOCAL_POST_ADDRESS, origin))
          : file;
      await to.put(name, new Uint8Array(body), type);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return missing;
}
