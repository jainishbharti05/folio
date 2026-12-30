import type { OpenDocument, Page, Workspace } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { PostBadge } from '../../blog/PostBadge';
import { PublishButton } from '../../blog/PublishButton';
import { canEdit, useIsBlogPost } from '../../data/access';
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
  const isBlogPost = useIsBlogPost()(page);
  return (
    <header className={styles.header}>
      <Link
        to={isBlogPost ? '/blog' : '/notes'}
        className={styles.back}
        aria-label={isBlogPost ? 'Back to the blog' : 'Back to all notes'}
      >
        <ArrowLeft size={20} aria-hidden />
      </Link>
      <div className={styles.path}>
        {parent ? (
          <Link to="/notes/$pageId" params={{ pageId: parent.id }}>
            {pageTitle(parent)}
          </Link>
        ) : (
          <Place workspace={workspace} isBlogPost={isBlogPost} />
        )}
        <span aria-hidden>/</span>
        <strong>{pageTitle(page)}</strong>
      </div>
      {!canEdit(page) && <span className={styles.viewOnly}>View only</span>}
      <PostBadge page={page} />
      {isBlogPost && <PublishButton page={page} />}
      <SyncStatus {...(document && { document })} />
      <People document={document} />
      <ShareButton page={page} />
      <NoteMenu page={page} />
    </header>
  );
}

interface PlaceProps {
  workspace: Workspace | undefined;
  isBlogPost: boolean;
}

function Place({ workspace, isBlogPost }: PlaceProps) {
  if (isBlogPost) return <Link to="/blog">Blog</Link>;
  if (workspace?.kind !== 'team') return <span>{workspace?.name ?? 'Shared with me'}</span>;
  return (
    <Link to="/teams/$teamId" params={{ teamId: workspace.id }}>
      {workspace.name}
    </Link>
  );
}
