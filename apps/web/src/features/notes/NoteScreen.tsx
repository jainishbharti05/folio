import { canOpen } from '@folio/document';
import { OpenDocument, type Page } from '@folio/sync-client';
import { usePages } from '../../data/NotesProvider';
import { Cover } from '../../design/Cover';
import { NoteEditor } from './editor/NoteEditor';
import { TitleField } from './editor/TitleField';
import { NoteHeader } from './NoteHeader';
import styles from './NoteScreen.module.css';
import { NoteUnavailable } from './NoteUnavailable';
import { useOpenDocument } from './useOpenDocument';

export function NoteScreen({ pageId }: { pageId: string }) {
  const page = usePages().find((candidate) => candidate.id === pageId);
  if (!page) return <NoteUnavailable reason="missing" />;
  // Checked before the document reaches the editor, which would delete blocks it doesn't know.
  if (!canOpen(page.schemaVersion)) return <NoteUnavailable reason="newer-version" />;
  return <OpenNote page={page} />;
}

function OpenNote({ page }: { page: Page }) {
  const document = useOpenDocument(page.id);
  if (document === 'missing' || document === 'unreadable') {
    return <NoteUnavailable reason={document} />;
  }

  const ready = document instanceof OpenDocument ? document : null;
  return (
    <div className={styles.note}>
      <NoteHeader page={page} document={ready} />
      <div className={styles.scroll}>
        <Cover cover={page.cover} shape="wide" className={styles.cover} />
        <article className={styles.page}>
          {ready ? (
            <>
              <TitleField document={ready} isNew={page.title === '' && page.preview === ''} />
              <NoteEditor document={ready} />
            </>
          ) : (
            <Loading />
          )}
        </article>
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
