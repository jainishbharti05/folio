import { setTimeout as wait } from 'node:timers/promises';
import { insertTestTeam, setTestRole, type TestDatabase } from '@folio/db/testing';
import { loadDocument } from '@folio/db';
import * as Y from 'yjs';
import { Device } from '../device';
import type { Person, ServerClient } from '../server-client';

export interface SharedPage {
  pageId: string;
  people: Person[];
  ownerId: string;
}

/** A page in a team of two people who may both edit. */
export async function createSharedPage(
  server: ServerClient,
  { db }: TestDatabase,
): Promise<SharedPage> {
  const people = [await server.signIn('asha'), await server.signIn('ben')];
  const users = await db.selectFrom('user').select('id').execute();
  const [owner, editor] = users.map(({ id }) => id);
  if (!people[0] || !owner || !editor) throw new Error('The test accounts are missing.');
  const workspaceId = await insertTestTeam(db, owner);
  await setTestRole(db, workspaceId, editor, 'editor');

  const device = await Device.create(server, people[0]);
  const pageId = await device.list.create({
    workspaceId,
    position: { parentId: null, afterId: null },
  });
  while (((await loadDocument(db, pageId))?.updates.length ?? 0) === 0) await wait(20);
  device.close();
  return { pageId, people, ownerId: owner };
}

export async function readStoredPage({ db }: TestDatabase, pageId: string): Promise<Y.Doc> {
  const doc = new Y.Doc();
  const stored = await loadDocument(db, pageId);
  doc.transact(() => {
    for (const update of stored?.updates ?? []) Y.applyUpdate(doc, update);
  });
  return doc;
}
