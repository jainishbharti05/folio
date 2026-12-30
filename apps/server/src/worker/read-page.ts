import type { ReadPage } from '@folio/db';
import { listImageIds } from '@folio/document';
import { z } from 'zod';
import { loadUpdates } from './load-updates';
import { readTasks } from './read-tasks';

const uuid = z.guid();

/** What the database keeps of a page besides its document. */
export const readPage: ReadPage = (updates) => {
  const doc = loadUpdates(updates);
  const content = {
    tasks: readTasks(doc),
    imageIds: listImageIds(doc).filter((id) => uuid.safeParse(id).success),
  };
  doc.destroy();
  return content;
};
