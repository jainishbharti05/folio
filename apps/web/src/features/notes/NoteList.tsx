import type { Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { PenLine, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { formatEdited, groupByEdited } from '../../data/format-date';
import { canEdit, useSharedPages, useNotePages } from '../../data/access';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { useTeams, useWorkspaces } from '../../data/workspaces';
import { useNow } from '../../data/useNow';
import { IconButton } from '../../design/Button';
import { Choices } from '../../design/Choices';
import { Cover } from '../../design/Cover';
import { SyncStatus } from '../../sync/SyncStatus';
import { UnsentMark } from '../../sync/UnsentMark';
import { NewTeamButton } from '../../teams/NewTeamButton';
import styles from './NoteList.module.css';

/** `all`, `mine`, `shared`, or the id of a team. */
type Filter = string;

interface Shown {
  pages: readonly Page[];
  /** Where a new note goes. */
  workspaceId?: string;
}

function useShown(filter: Filter): Shown {
  const all = useNotePages();
  const shared = useSharedPages();
  const workspaces = useWorkspaces();
  if (filter === 'shared') return { pages: shared };
  const workspace = workspaces.find(
    ({ id, kind }) => id === filter || (filter === 'mine' && kind === 'personal'),
  );
  if (!workspace) return { pages: all };
  return {
    pages: all.filter(({ workspaceId }) => workspaceId === workspace.id),
    ...(canEdit(workspace) && { workspaceId: workspace.id }),
  };
}

export function NoteList() {
  const [filter, setFilter] = useState<Filter>('all');
  const teams = useTeams();
  const { pages, workspaceId } = useShown(filter);
  const filters = [
    { id: 'all', name: 'All' },
    { id: 'mine', name: 'Mine' },
    ...teams.map(({ id, name }) => ({ id, name })),
    { id: 'shared', name: 'Shared' },
  ];
  const now = useNow();
  const createNote = useCreateNote();
  const newestFirst = pages.toSorted((a, b) => b.updatedAt - a.updatedAt);
  const groups = [
    ...Map.groupBy(newestFirst, (page) =>
      page.isPinned ? 'Pinned' : groupByEdited(page.updatedAt, now),
    ),
  ];
  // The others are in order already.
  const pinnedFirst = groups.toSorted(
    ([a], [b]) => Number(b === 'Pinned') - Number(a === 'Pinned'),
  );

  return (
    <>
      <header className={styles.header}>
        <h1>Notes</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
        <IconButton
          label="New drawing"
          onPress={() => void createNote({ workspaceId, kind: 'drawing' })}
        >
          <PenLine size={18} aria-hidden />
        </IconButton>
        <IconButton label="New note" onPress={() => void createNote({ workspaceId })}>
          <Plus size={18} aria-hidden />
        </IconButton>
      </header>
      <div className={styles.filters}>
        <span id="note-filter" className={styles.filterName}>
          Show
        </span>
        <Choices labelledBy="note-filter" options={filters} value={filter} onChange={setFilter} />
      </div>
      <ul className={styles.teams} aria-label="Teams">
        {teams.map((team) => (
          <li key={team.id}>
            <Link to="/teams/$teamId" params={{ teamId: team.id }} className={styles.team}>
              <Users size={16} aria-hidden />
              {team.name}
            </Link>
          </li>
        ))}
        <li>
          <NewTeamButton className={styles.team} />
        </li>
      </ul>
      {pages.length === 0 && filter === 'shared' && (
        <p className={styles.none}>Notes people share with you appear here.</p>
      )}
      {pinnedFirst.map(([name, notes]) => (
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
