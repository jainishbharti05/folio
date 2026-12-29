import { setTimeout as wait } from 'node:timers/promises';
import { appendUpdates, compactPage } from '@folio/db';
import type { TestDatabase } from '@folio/db/testing';
import { getBody, SCHEMA_VERSION } from '@folio/document';
import { mergeDocument } from '@folio/server/worker';
import { sql } from 'kysely';
import * as Y from 'yjs';
import { Device } from '../device';
import { digest } from './digest';
import { MeteredServerClient } from './metered-server-client';
import { ServerInProcess } from './server-in-process';
import { createSharedPage, readStoredPage, type SharedPage } from './shared-page';

const WORDS_PER_PARAGRAPH = 80;
const LETTERS_PER_WORD = 5;
const MISTAKES = 0.05;
const ROWS_PER_INSERT = 500;
const LOADS = 5;

/** Types a page with one stored edit per keystroke and compares it before and after compaction. */
export async function measureStorage(database: TestDatabase, words: number) {
  const setup = await ServerInProcess.start(database.url, null);
  const page = await createSharedPage(setup, database);
  await setup.stop();
  const keystrokes = await typeWords(database, page, words);

  const before = await measure(database, page);
  const content = digest(await readStoredPage(database, page.pageId));
  const startedAt = performance.now();
  await compactPage(database.db, page.pageId, mergeDocument);
  const compactionMs = Math.round(performance.now() - startedAt);
  const after = await measure(database, page);
  const isEqual = digest(await readStoredPage(database, page.pageId)) === content;

  return { words, keystrokes, before, after, compactionMs, contentEqual: isEqual };
}

async function typeWords(
  database: TestDatabase,
  { pageId, ownerId }: SharedPage,
  words: number,
): Promise<number> {
  const doc = await readStoredPage(database, pageId);
  const updates: { authorId: string; update: Uint8Array }[] = [];
  doc.on('update', (update: Uint8Array) => updates.push({ authorId: ownerId, update }));

  let text = new Y.XmlText();
  for (let word = 0; word < words; word += 1) {
    if (word % WORDS_PER_PARAGRAPH === 0) text = startParagraph(doc);
    for (const letter of `${randomWord()} `) {
      text.insert(text.length, letter);
      if (Math.random() < MISTAKES) {
        text.insert(text.length, 'x');
        text.delete(text.length - 1, 1);
      }
    }
  }
  for (let start = 0; start < updates.length; start += ROWS_PER_INSERT) {
    await appendUpdates(
      database.db,
      pageId,
      updates.slice(start, start + ROWS_PER_INSERT),
      SCHEMA_VERSION,
    );
  }
  return updates.length;
}

function startParagraph(doc: Y.Doc): Y.XmlText {
  const text = new Y.XmlText();
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [text]);
  getBody(doc).push([paragraph]);
  return text;
}

function randomWord(): string {
  return Array.from({ length: LETTERS_PER_WORD }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join('');
}

async function measure(database: TestDatabase, page: SharedPage) {
  const { rows } = await sql<{ rows: number; bytes: number }>`
    SELECT count(*)::int AS rows, coalesce(sum(octet_length(data)), 0)::int AS bytes FROM (
      SELECT update AS data FROM page_updates WHERE page_id = ${page.pageId}
      UNION ALL SELECT state FROM page_snapshots WHERE page_id = ${page.pageId}
    ) stored
  `.execute(database.db);

  const loads: number[] = [];
  for (let load = 0; load < LOADS; load += 1) {
    const startedAt = performance.now();
    (await readStoredPage(database, page.pageId)).destroy();
    loads.push(performance.now() - startedAt);
  }
  return {
    rows: rows[0]?.rows ?? 0,
    kilobytes: Math.round((rows[0]?.bytes ?? 0) / 1000),
    serverLoadMs: Math.round(loads.sort((a, b) => a - b)[LOADS >> 1] ?? 0),
    ...(await openOnNewDevice(database, page)),
  };
}

/**
 * What it costs a device that has never seen the page. The server is a new one, so it has to
 * read the page from the database first.
 */
async function openOnNewDevice(database: TestDatabase, { pageId, people }: SharedPage) {
  const server = await ServerInProcess.start(database.url, null);
  const [person] = people;
  if (!person) throw new Error('Nobody is there to open the page.');
  const metered = new MeteredServerClient(server.getPort);
  const startedAt = performance.now();
  const device = await Device.create(metered, person);
  const screen = await device.open(pageId);
  while (device.sync.getPageState(pageId) !== 'synced') await wait(5);
  const newDeviceMs = Math.round(performance.now() - startedAt);
  await screen.close();
  device.close();
  await server.stop();
  return { newDeviceMs, newDeviceKilobytes: Math.round(metered.bytesReceived / 1000) };
}
