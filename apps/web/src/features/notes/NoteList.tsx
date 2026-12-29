import type { Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { PenLine, Plus } from 'lucide-react';
import { formatEdited, groupByEdited } from '../../data/format-date';
import { usePages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { useNow } from '../../data/useNow';
import { IconButton } from '../../design/Button';
import { Cover } from '../../design/Cover';
import { SyncStatus } from '../../sync/SyncStatus';
import { UnsentMark } from '../../sync/UnsentMark';
import styles from './NoteList.module.css';

export function NoteList() {
  const pages = usePages();
  const now = useNow();
  const createNote = useCreateNote();
  const newestFirst = pages.toSorted((a, b) => b.updatedAt - a.updatedAt);
  const groups = Map.groupBy(newestFirst, (page) => groupByEdited(page.updatedAt, now));

  return (
    <>
      <header className={styles.header}>
        <h1>Notes</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
        <IconButton label="New drawing" onPress={() => void createNote({ kind: 'drawing' })}>
          <PenLine size={18} aria-hidden />
        </IconButton>
        <IconButton label="New note" onPress={() => void createNote()}>
          <Plus size={18} aria-hidden />
        </IconButton>
      </header>
      {[...groups].map(([name, notes]) => (
        <section key={name} className={styles.group}>
          <h2>{name}</h2>
          <ul>
            {notes.map((page) => (
              <NoteListItem key={page.id} page={page} now={now} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function NoteListItem({ page, now }: { page: Page; now: number }) {
  return (
    <li>
      <Link to="/notes/$pageId" params={{ pageId: page.id }} className={styles.item}>
        <span className={styles.title}>{pageTitle(page)}</span>
        <span className={styles.preview}>
          {page.preview || (page.kind === 'drawing' ? 'Drawing' : 'No text yet')}
        </span>
        <span className={styles.edited}>
          {formatEdited(page.updatedAt, now)}
          <UnsentMark pageId={page.id} />
        </span>
        <Cover cover={page.cover} className={styles.cover} />
      </Link>
    </li>
  );
}
