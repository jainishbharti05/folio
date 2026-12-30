import type { Database } from '@folio/db';
import type { Logger } from 'pino';
import type { ObjectStore } from '../images/object-store';
import type { PushSender } from '../push/push-sender';
import { compactPages } from './compaction-job';
import { deleteExpiredPages } from './deleted-page-job';
import { deleteUnusedImages } from './image-cleanup-job';
import { createPageProjection } from './page-projection-job';
import { deleteExpiredPosts } from './post-cleanup-job';
import { sendReminders } from './reminder-job';

export interface Job {
  name: string;
  everyMs: number;
  run: () => Promise<void>;
}

interface JobsOptions {
  db: Database;
  /** Null if reminders can't reach devices. */
  sender: PushSender | null;
  /** Null if there is no place for files. */
  store: ObjectStore | null;
  log: Logger;
}

const SECOND_MS = 1_000;
const HOUR_MS = 60 * 60 * SECOND_MS;

/** All of them are safe to run in several places at once. */
export function createJobs({ db, sender, store, log }: JobsOptions) {
  /** What people wait for. In this order, one round takes an edit to its reminder. */
  const prompt: Job[] = [
    { name: 'pages', everyMs: SECOND_MS, run: createPageProjection(db, log) },
    { name: 'compaction', everyMs: 10 * SECOND_MS, run: () => compactPages(db, log) },
  ];
  if (sender) {
    const run = () => sendReminders(db, sender, log);
    prompt.push({ name: 'reminders', everyMs: 5 * SECOND_MS, run });
  }
  const cleanup: Job[] = store
    ? [
        { name: 'images', everyMs: HOUR_MS, run: () => deleteUnusedImages(db, store, log) },
        { name: 'deleted pages', everyMs: HOUR_MS, run: () => deleteExpiredPages(db, store, log) },
        { name: 'posts', everyMs: 30 * SECOND_MS, run: () => deleteExpiredPosts(db, store, log) },
      ]
    : [];
  return { prompt, cleanup };
}
