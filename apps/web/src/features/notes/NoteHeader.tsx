import type { OpenDocument, Page, Workspace } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PostBadge } from '../../blog/PostBadge';
import { canEdit } from '../../data/access';
import { useWorkspaceOf } from '../../data/workspaces';
import { usePages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import styles from './NoteHeader.module.css';
import { NoteMenu } from './NoteMenu';
import { People } from '../../presence/People';
import { ShareButton } from '../../sharing/ShareButton';
import { SyncStatus } from '../../sync/SyncStatus';

interface NoteHeaderProps {
  page: Page;
  document: OpenDocument | null;
}

export function NoteHeader({ page, document }: NoteHeaderProps) {
  const workspace = useWorkspaceOf(page);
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
          <Place workspace={workspace} />
        )}
        <span aria-hidden>/</span>
        <strong>{pageTitle(page)}</strong>
      </div>
      {!canEdit(page) && <span className={styles.viewOnly}>View only</span>}
      <PostBadge page={page} />
      <SyncStatus {...(document && { document })} />
      <People document={document} />
      <ShareButton page={page} />
      <NoteMenu page={page} />
    </header>
  );
}

function Place({ workspace }: { workspace: Workspace | undefined }) {
  if (workspace?.kind !== 'team') return <span>{workspace?.name ?? 'Shared with me'}</span>;
  return (
    <Link to="/teams/$teamId" params={{ teamId: workspace.id }}>
      {workspace.name}
    </Link>
  );
}
