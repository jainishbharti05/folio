import { appendUpdates, compactPage, deleteTeam, type AccessRole } from '@folio/db';
import {
  createTestDatabase,
  insertTestTeam,
  setTestRole,
  type TestDatabase,
} from '@folio/db/testing';
import { getBody, getTitle } from '@folio/document';
import { imagePath, pageListSchema, postPath, type Post, type PostCheck } from '@folio/protocol';
import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { pino } from 'pino';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import * as Y from 'yjs';
import { createS3Store, type ObjectStore } from '../src/images/object-store';
import { deleteExpiredPosts, mergeDocument } from '../src/worker/index';
import { block, paragraph } from './note-builder';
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
let doc: Y.Doc;

beforeAll(async () => {
  database = await createTestDatabase();
  app = createTestApp(database, { objectStore: OBJECT_STORE });
  asha = await signIn(app, 'asha');
  ben = await signIn(app, 'ben');
});
afterAll(async () => {
  await app.close();
  await database.drop();
});
beforeEach(async () => {
  team = await insertTestTeam(database.db, asha.id);
  pageId = randomUUID();
  await changeList({
    type: 'create',
    pageId,
    workspaceId: team,
    parentId: null,
    sortKey: 'a0',
    kind: 'text',
    schemaVersion: 1,
  });
  doc = new Y.Doc();
  await edit(() => {
    getTitle(doc).insert(0, 'Three days in Hampi');
    getBody(doc).insert(0, [paragraph('We took the night train.')]);
  });
});

const changeList = (change: object) =>
  send(asha, '/api/page-commands', { id: randomUUID(), change });

/** Stores what `change` does to the note, as the sync server would. */
async function edit(change: () => void): Promise<void> {
  const before = Y.encodeStateVector(doc);
  doc.transact(change);
  const update = Y.encodeStateAsUpdate(doc, before);
  await appendUpdates(database.db, pageId, [{ authorId: asha.id, update }], 1);
}

async function send(person: Person, url: string, payload: object = {}): Promise<number> {
  const headers = { origin: ORIGIN, cookie: person.cookie };
  return (await app.inject({ method: 'POST', url, headers, payload })).statusCode;
}

const publish = (slug = 'hampi', person = asha) =>
  send(person, `/api/pages/${pageId}/post/publish`, { slug });
const unpublish = () => send(asha, `/api/pages/${pageId}/post/unpublish`);

/** Without a cookie, as a reader. */
const read = (url: string, headers: Record<string, string> = {}) => app.inject({ url, headers });

async function readPost(person = asha): Promise<Post | null> {
  const response = await app.inject({ url: '/api/pages', headers: { cookie: person.cookie } });
  const { pages } = pageListSchema.parse(response.json());
  return pages.find(({ id }) => id === pageId)?.post ?? null;
}

async function readAddress(): Promise<string> {
  const post = await readPost();
  if (!post) throw new Error('The note has no post.');
  return postPath(post);
}

async function upload(id: string): Promise<void> {
  const file = await sharp({
    create: { width: 1200, height: 600, channels: 3, background: '#4a7c59' },
  })
    .png()
    .toBuffer();
  const headers = { origin: ORIGIN, cookie: asha.cookie, 'content-type': 'image/png' };
  const url = imagePath(pageId, id);
  const { statusCode } = await app.inject({ method: 'PUT', url, headers, payload: file });
  expect(statusCode).toBe(200);
}

async function addImage(alt = 'A temple'): Promise<string> {
  const imageId = randomUUID();
  const attributes = { imageId, width: 1200, height: 600, alt };
  await edit(() => getBody(doc).insert(1, [block('image', attributes)]));
  return imageId;
}

test('a post that was started in the blog is listed as one, and is published like a note', async () => {
  await changeList({
    type: 'create',
    pageId: (pageId = randomUUID()),
    workspaceId: team,
    parentId: null,
    sortKey: 'a1',
    kind: 'post',
    schemaVersion: 1,
  });
  await edit(() => getTitle(doc).insert(0, 'Written here: '));
  const response = await app.inject({ url: '/api/pages', headers: { cookie: asha.cookie } });
  const { pages } = pageListSchema.parse(response.json());
  expect(pages.find(({ id }) => id === pageId)).toMatchObject({ kind: 'post', post: null });
  expect(await publish('written-here')).toBe(200);
  expect((await read(await readAddress())).statusCode).toBe(200);
});

test('a post stays the same until it is published again', async () => {
  expect(await publish()).toBe(200);
  const address = await readAddress();
  const first = await read(address);
  expect(first.statusCode).toBe(200);
  expect(first.body).toContain('We took the night train.');
  expect(first.body).toContain('Asha Rao');

  await edit(() => getBody(doc).insert(1, [paragraph('It was late.')]));
  expect((await read(address)).body).toBe(first.body);
  expect(await readPost()).toMatchObject({ status: 'published', hasNewerChanges: true });

  expect(await publish()).toBe(200);
  expect((await read(address)).body).toContain('It was late.');
  expect(await readPost()).toMatchObject({ status: 'published', hasNewerChanges: false });
});

test('compacting the note is not a change, and hides none', async () => {
  await publish();
  await compactPage(database.db, pageId, mergeDocument);
  expect((await readPost())?.hasNewerChanges).toBe(false);
  await edit(() => getTitle(doc).insert(0, 'My '));
  await compactPage(database.db, pageId, mergeDocument);
  expect((await readPost())?.hasNewerChanges).toBe(true);
});

test('the page has no scripts, and forbids them', async () => {
  await publish();
  const { body, headers } = await read(await readAddress());
  expect(body).not.toContain('<script');
  expect(headers['content-security-policy']).toContain("default-src 'none'");
  expect(headers['content-security-policy']).not.toContain('script-src');
  expect(body).not.toMatch(/@example|email/);
});

test('an earlier address leads to the new one', async () => {
  await publish('hampi');
  const before = await readAddress();
  await publish('hampi-by-train');
  const answer = await read(before);
  expect(answer.statusCode).toBe(302);
  expect(answer.headers.location).toBe(await readAddress());
});

test('a browser that has the page gets no second copy', async () => {
  await publish();
  const address = await readAddress();
  const tag = String((await read(address)).headers.etag);
  expect((await read(address, { 'if-none-match': tag })).statusCode).toBe(304);
  await publish();
  expect((await read(address, { 'if-none-match': tag })).statusCode).toBe(200);
});

test('a post has its own copy of the images', async () => {
  const imageId = await addImage();
  await upload(imageId);
  await publish();
  const { body } = await read(await readAddress());
  const files = [...body.matchAll(/\/p\/files\/[\w/-]+\.webp/g)].map(([file]) => file);
  expect(new Set(files).size).toBe(2);
  expect(body).toContain('width="1200" height="600" alt="A temple"');
  expect(body).toContain('800w');
  expect(body).not.toContain(imageId);
  for (const file of files) {
    const image = await read(file);
    expect([image.statusCode, image.headers['content-type']]).toEqual([200, 'image/webp']);
  }

  await unpublish();
  for (const file of files) expect((await read(file)).statusCode).toBe(404);
});

test('the check counts what readers would miss', async () => {
  const check = async () => {
    const url = `/api/pages/${pageId}/post`;
    return (await app.inject({ url, headers: { cookie: asha.cookie } })).json<PostCheck>();
  };
  expect(await check()).toEqual({
    slug: 'three-days-in-hampi',
    hasTitle: true,
    imagesWithoutAlt: 0,
    missingImages: 0,
  });
  await addImage('');
  await edit(() => getTitle(doc).delete(0, getTitle(doc).length));
  expect(await check()).toEqual({
    slug: 'post',
    hasTitle: false,
    imagesWithoutAlt: 1,
    missingImages: 1,
  });
  expect(await publish()).toBe(200);
  expect((await read(await readAddress())).body).not.toContain('<img');
});

test('a draft and an unpublished post are not public', async () => {
  expect(await send(asha, `/api/pages/${pageId}/post/draft`, { slug: 'hampi' })).toBe(200);
  expect(await readPost()).toMatchObject({ status: 'draft', slug: 'hampi' });
  const address = await readAddress();
  expect((await read(address)).statusCode).toBe(404);

  await publish();
  expect(await readAddress()).toBe(address);
  await unpublish();
  expect(await readPost()).toMatchObject({ status: 'unpublished', publishedAt: null });
  expect((await read(address)).statusCode).toBe(410);

  await publish();
  expect((await read(address)).statusCode).toBe(200);
});

test('the id of a note leads to its post, but only while it is published', async () => {
  const find = (id = pageId) => read(`/api/posts/${id}`);
  expect((await find()).statusCode).toBe(404);
  await send(asha, `/api/pages/${pageId}/post/draft`, { slug: 'hampi' });
  expect((await find()).statusCode).toBe(404);
  await publish();
  expect((await find()).json()).toEqual({ path: await readAddress() });
  expect((await find(pageId.toUpperCase())).statusCode).toBe(200);
  await unpublish();
  expect((await find()).statusCode).toBe(404);
  expect((await find('not-an-id')).statusCode).toBe(404);
});

test('a draft can be forgotten', async () => {
  await send(asha, `/api/pages/${pageId}/post/draft`, { slug: 'hampi' });
  expect(await unpublish()).toBe(200);
  expect(await readPost()).toBeNull();
});

test('deleting the note or its team unpublishes the post', async () => {
  await publish();
  const address = await readAddress();
  await changeList({ type: 'delete', pageId });
  expect((await read(address)).statusCode).toBe(410);
  // Coming back from Undo doesn't make it public again.
  await changeList({ type: 'restore', pageId });
  expect((await read(address)).statusCode).toBe(410);

  await publish();
  expect((await read(address)).statusCode).toBe(200);
  await deleteTeam(database.db, team);
  expect((await read(address)).statusCode).toBe(410);
});

test('a note that is deleted while it is being published stays private', async () => {
  await publish();
  const address = await readAddress();
  // Deleting it waits for nothing, so whichever commits last must leave the post unpublished.
  await Promise.all([publish(), changeList({ type: 'delete', pageId })]);
  expect((await read(address)).statusCode).toBe(410);
});

test('only owners see the post of a note', async () => {
  await publish();
  for (const role of ['viewer', 'editor'] satisfies AccessRole[]) {
    await setTestRole(database.db, team, ben.id, role);
    expect(await readPost(ben)).toBeNull();
    expect(await publish('mine', ben)).toBe(403);
  }
});

test.each(['', 'Hampi', 'a--b', '-a', 'a/b', '../x', 'a'.repeat(81)])(
  'the address %j is refused',
  async (slug) => {
    expect(await publish(slug)).toBe(400);
  },
);

test('a failure on the way leaves readers with the earlier version', async () => {
  const imageId = await addImage();
  await upload(imageId);
  await publish();
  const address = await readAddress();
  const { body } = await read(address);
  await store.delete(`images/${pageId}/${imageId}/large.webp`);
  await edit(() => getTitle(doc).insert(0, 'My '));
  expect(await publish()).toBe(500);
  expect((await read(address)).body).toBe(body);
});

test('the files of a version go once nobody gets them', async () => {
  await publish();
  await publish();
  await unpublish();
  const deleted: string[] = [];
  const watched: ObjectStore = {
    ...store,
    delete: (name) => {
      deleted.push(name);
      return store.delete(name);
    },
  };
  await deleteExpiredPosts(database.db, watched, log);
  const mine = deleted.filter((name) => name.endsWith('index.html'));
  expect(mine.length).toBeGreaterThanOrEqual(2);
  for (const name of mine) expect(await store.get(name)).toBeNull();
  const left = await database.db
    .selectFrom('post_revisions')
    .innerJoin('posts', 'posts.id', 'post_revisions.post_id')
    .select('post_revisions.id')
    .where('page_id', '=', pageId)
    .execute();
  expect(left).toEqual([]);
});

test('the fonts of a post come from this server', async () => {
  await publish();
  const { body } = await read(await readAddress());
  const [font = ''] = /\/p\/fonts\/hanken[\w-]+latin-wght[\w-]+\.woff2/.exec(body) ?? [];
  const answer = await read(font);
  expect([answer.statusCode, answer.headers['content-type']]).toEqual([200, 'font/woff2']);
  expect((await read('/p/fonts/package.json')).statusCode).toBe(404);
  // The target in docs/publishing.md.
  expect(Buffer.byteLength(body)).toBeLessThan(100_000);
});
