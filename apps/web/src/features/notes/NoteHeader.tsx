import type { OpenDocument, Page } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { usePages, usePersonalWorkspace } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import styles from './NoteHeader.module.css';
import { NoteMenu } from './NoteMenu';
import { People } from '../../presence/People';
import { SyncStatus } from '../../sync/SyncStatus';

interface NoteHeaderProps {
  page: Page;
  document: OpenDocument | null;
}

export function NoteHeader({ page, document }: NoteHeaderProps) {
  const workspace = usePersonalWorkspace();
  const parent = usePages().find((candidate) => candidate.id === page.parentId);
  return (
    <header className={styles.header}>
      <Link to="/notes" className={styles.back} aria-label="Back to all notes">
        <ArrowLeft size={20} aria-hidden />
      </Link>
      <div className={styles.path}>
        {parent ? (
          <Link to="/notes/$pageId" params={{ pageId: parent.id }}>
            {pageTitle(parent)}
          </Link>
        ) : (
          <span>{workspace.name}</span>
        )}
        <span aria-hidden>/</span>
        <strong>{pageTitle(page)}</strong>
      </div>
      <SyncStatus {...(document && { document })} />
      <People document={document} />
      <NoteMenu page={page} />
    </header>
  );
}
