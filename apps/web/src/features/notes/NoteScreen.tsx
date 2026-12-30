import { canOpen } from '@folio/document';
import { OpenDocument, type Page } from '@folio/sync-client';
import { Suspense } from 'react';
import { canEdit } from '../../data/access';
import { usePages } from '../../data/NotesProvider';
import { useSharedPresence } from '../../presence/usePresence';
import { useSyncStatus } from '../../data/useSyncStatus';
import { Cover } from '../../design/Cover';
import { DrawingBody, NoteBody } from './load-editor';
import { NoteHeader } from './NoteHeader';
import styles from './NoteScreen.module.css';
import { NoteUnavailable } from './NoteUnavailable';
import { useOpenDocument } from './useOpenDocument';

export function NoteScreen({ pageId, taskId }: { pageId: string; taskId?: string | undefined }) {
  const page = usePages().find((candidate) => candidate.id === pageId);
  if (!page) return <NoteUnavailable reason="missing" />;
  // Checked before the document reaches the editor, which would delete blocks it doesn't know.
  if (!canOpen(page.schemaVersion)) return <NoteUnavailable reason="newer-version" />;
  // Getting or losing the right to edit starts over, because the editor is a different one.
  return <OpenNote key={String(canEdit(page))} page={page} taskId={taskId} />;
}

function OpenNote({ page, taskId }: { page: Page; taskId: string | undefined }) {
  const document = useOpenDocument(page.id, !canEdit(page));
  const ready = document instanceof OpenDocument ? document : null;
  const { connection } = useSyncStatus();
  useSharedPresence(ready);
  if (document === 'unreadable') return <NoteUnavailable reason="unreadable" />;
  if (document === 'not-here' && connection === 'offline') {
    return <NoteUnavailable reason="not-here" />;
  }

  return (
    <div className={styles.note}>
      <NoteHeader page={page} document={ready} />
      <Suspense fallback={<Opening page={page} />}>
        {!ready && <Opening page={page} />}
        {ready && page.kind === 'drawing' && <DrawingBody page={page} document={ready} />}
        {ready && page.kind !== 'drawing' && (
          <NoteBody page={page} document={ready} taskId={taskId} />
        )}
      </Suspense>
    </div>
  );
}

/** The same places as the open note, so nothing jumps when it arrives. */
function Opening({ page }: { page: Page }) {
  if (page.kind === 'drawing') return <div className={styles.body} />;
  return (
    <div className={styles.body}>
      <div className={styles.toolbarSpace} />
      <div className={styles.scroll}>
        <Cover cover={page.cover} shape="wide" className={styles.cover} />
        <div className={styles.page}>
          <Loading />
        </div>
      </div>
    </div>
  );
}

/** Appears only after 300 ms, because notes usually open faster than that. */
function Loading() {
  return (
    <div className={styles.loading} role="status" aria-label="Opening the note">
      <span />
      <span />
      <span />
    </div>
  );
}
