import type { Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { PenLine, Plus } from 'lucide-react';
import { useState } from 'react';
import { formatEdited, groupByEdited } from '../../data/format-date';
import { useSharedPages } from '../../data/access';
import { usePages, usePersonalWorkspace } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { useNow } from '../../data/useNow';
import { IconButton } from '../../design/Button';
import { Choices } from '../../design/Choices';
import { Cover } from '../../design/Cover';
import { SyncStatus } from '../../sync/SyncStatus';
import { UnsentMark } from '../../sync/UnsentMark';
import styles from './NoteList.module.css';

const FILTERS = [
  { id: 'all', name: 'All' },
  { id: 'mine', name: 'Mine' },
  { id: 'shared', name: 'Shared' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];

function useFilteredPages(filter: Filter): readonly Page[] {
  const all = usePages();
  const shared = useSharedPages();
  const mine = usePersonalWorkspace();
  if (filter === 'all') return all;
  return filter === 'shared' ? shared : all.filter(({ workspaceId }) => workspaceId === mine.id);
}

export function NoteList() {
  const [filter, setFilter] = useState<Filter>('all');
  const pages = useFilteredPages(filter);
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
      <div className={styles.filters}>
        <span id="note-filter" className={styles.filterName}>
          Show
        </span>
        <Choices labelledBy="note-filter" options={FILTERS} value={filter} onChange={setFilter} />
      </div>
      {pages.length === 0 && filter === 'shared' && (
        <p className={styles.none}>Notes people share with you appear here.</p>
      )}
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
