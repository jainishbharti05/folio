import {
  createTestDatabase,
  insertTestTeam,
  setTestRole,
  type TestDatabase,
} from '@folio/db/testing';
import { IMAGE_LIMITS, imagePath } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import * as Y from 'yjs';
import { createS3Store } from '../src/images/object-store';
import { createPageProjection, deleteUnusedImages } from '../src/worker/index';
import { createTestApp, ORIGIN, signIn, type Person } from './test-app';

const OBJECT_STORE = {
  endpoint: 'http://localhost:8333',
  bucket: 'folio',
  accessKey: 'folio',
  secretKey: 'folio-local-only',
};
const store = createS3Store(OBJECT_STORE);
const log = pino({ level: 'silent' });

let database: TestDatabase;
let app: FastifyInstance;
let asha: Person;
let ben: Person;
let team: string;
let pageId: string;
/** A photo as a phone makes it: turned, with a place in it. */
let photo: Buffer;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database, { objectStore: OBJECT_STORE });
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
  team = await insertTestTeam(database.db, asha.id);
  photo = await sharp({
    create: { width: 2000, height: 1000, channels: 3, background: '#4a7c59' },
  })
    .jpeg()
    .withExif({
      IFD0: { Make: 'Pinhole', Orientation: '6' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '12/1 58/1 0/1' },
    })
    .withMetadata({ orientation: 6 })
    .toBuffer();
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  await setTestRole(database.db, team, ben.id, 'editor');
  pageId = randomUUID();
  const change = {
    type: 'create',
    pageId,
    workspaceId: team,
    parentId: null,
    sortKey: 'a0',
    kind: 'text',
    schemaVersion: 1,
  };
  await app.inject({
    method: 'POST',
    url: '/api/page-commands',
    headers: { origin: ORIGIN, cookie: asha.cookie },
    payload: { id: randomUUID(), change },
  });
});

interface Upload {
  person?: Person;
  file?: Buffer;
  type?: string;
  to?: FastifyInstance;
}

async function upload(id: string, { person = asha, file = photo, type, to = app }: Upload = {}) {
  const response = await to.inject({
    method: 'PUT',
    url: imagePath(pageId, id),
    headers: { origin: ORIGIN, cookie: person.cookie, 'content-type': type ?? 'image/jpeg' },
    payload: file,
  });
  return response.statusCode;
}

function download(id: string, person = asha, size = 'large', page = pageId) {
  const url = `${imagePath(page, id)}?size=${size}`;
  return app.inject({ url, headers: { cookie: person.cookie } });
}

test('an uploaded photo comes back in two sizes, upright, and without where it was taken', async () => {
  const before = await sharp(photo).metadata();
  expect(before.exif?.includes('Pinhole')).toBe(true);
  const id = randomUUID();
  expect(await upload(id)).toBe(200);

  const large = await download(id, ben);
  expect(large.statusCode).toBe(200);
  expect(large.headers).toMatchObject({
    'content-type': 'image/webp',
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, no-store',
  });
  const metadata = await sharp(large.rawPayload).metadata();
  // It was stored lying on its side, 1,000 wide when upright, and is not made larger.
  expect(metadata).toMatchObject({ format: 'webp', width: 1000, height: 2000 });
  expect(metadata.exif).toBeUndefined();
  expect(metadata.xmp).toBeUndefined();
  const small = await download(id, ben, 'small');
  expect(await sharp(small.rawPayload).metadata()).toMatchObject({ width: 800, height: 1600 });
});

test('uploading again changes nothing, and an id belongs to one image', async () => {
  const id = randomUUID();
  expect(await upload(id)).toBe(200);
  expect(await upload(id, { person: ben })).toBe(200);
  const other = await sharp(photo).resize(50).jpeg().toBuffer();
  expect(await upload(id, { file: other })).toBe(409);
  const { count } = await database.db
    .selectFrom('images')
    .select(({ fn }) => fn.countAll<string>().as('count'))
    .where('page_id', '=', pageId)
    .executeTakeFirstOrThrow();
  expect(count).toBe('1');
});

test('each role may do what it may do with the text', async () => {
  const id = randomUUID();
  await setTestRole(database.db, team, ben.id, 'viewer');
  expect(await upload(id, { person: ben })).toBe(403);
  expect(await upload(id)).toBe(200);
  expect((await download(id, ben)).statusCode).toBe(200);

  await setTestRole(database.db, team, ben.id, null);
  expect(await upload(randomUUID(), { person: ben })).toBe(404);
  expect((await download(id, ben)).statusCode).toBe(404);
  expect((await app.inject({ url: imagePath(pageId, id) })).statusCode).toBe(401);
  // Knowing the id of an image doesn't help on a page that doesn't have it.
  expect((await download(id, asha, 'large', team)).statusCode).toBe(404);
});

test('only images are taken, and only up to the limits', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
  expect(await upload(randomUUID(), { file: svg, type: 'image/svg+xml' })).toBe(415);
  expect(await upload(randomUUID(), { file: svg })).toBe(422);
  const gif = await sharp(photo).resize(20).gif().toBuffer();
  expect(await upload(randomUUID(), { file: gif, type: 'image/png' })).toBe(422);
  expect(await upload(randomUUID(), { file: photo.subarray(0, photo.length / 2) })).toBe(422);
  expect(await upload(randomUUID(), { file: Buffer.alloc(IMAGE_LIMITS.bytes + 1) })).toBe(413);
  const huge = await sharp({
    create: { width: 8000, height: 5001, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  expect(await upload(randomUUID(), { file: huge, type: 'image/png' })).toBe(422);
});

test('without an object store, or while it is gone, the device is told to try later', async () => {
  const without = createTestApp(database);
  expect(await upload(randomUUID(), { to: without })).toBe(503);
  await without.close();
  const gone = createTestApp(database, {
    objectStore: { ...OBJECT_STORE, endpoint: 'http://127.0.0.1:9' },
  });
  const id = randomUUID();
  expect(await upload(id, { to: gone })).toBe(500);
  await gone.close();
  expect(await upload(id)).toBe(200);
});

test('an image is deleted 30 days after no block uses it, and not when it is used again', async () => {
  const id = randomUUID();
  const block = new Y.XmlElement('image');
  block.setAttribute('imageId', id);
  const doc = new Y.Doc();
  doc.getXmlFragment('body').push([block]);
  const saveDoc = async () => {
    const update = Buffer.from(Y.encodeStateAsUpdate(doc));
    await database.db.insertInto('page_updates').values({ page_id: pageId, update }).execute();
    await database.db.insertInto('page_changes').values({ page_id: pageId }).execute();
  };
  const project = createPageProjection(database.db, log);
  const passDays = (days: number) =>
    database.pool.query(
      `UPDATE images SET unreferenced_since = unreferenced_since - make_interval(days => $1)
       WHERE page_id = $2`,
      [days, pageId],
    );
  const cleanUp = () => deleteUnusedImages(database.db, store, log);

  // The block is there first, as when a device sends text before a large photo.
  await saveDoc();
  await project();
  await upload(id);
  await project();
  await passDays(40);
  await cleanUp();
  expect((await download(id)).statusCode).toBe(200);

  doc.getXmlFragment('body').delete(0);
  await saveDoc();
  await project();
  await passDays(29);
  await cleanUp();
  expect((await download(id)).statusCode).toBe(200);
  await passDays(2);
  await cleanUp();
  expect((await download(id)).statusCode).toBe(404);
  expect(await store.get(`images/${pageId}/${id}/large.webp`)).toBeNull();
});
