import { Outlet, useParams } from '@tanstack/react-router';
import { useNotePages } from '../../data/access';
import { useCreateNote } from '../../data/useCreateNote';
import { Button } from '../../design/Button';
import { SyncStatus } from '../../sync/SyncStatus';
import { NoteList } from './NoteList';
import styles from './NotesScreen.module.css';
import { useNoteListVisible } from './useNoteListVisible';

/** The list with the open note beside it. On narrow screens, one or the other. */
export function NotesScreen() {
  const { pageId } = useParams({ strict: false });
  const hasNotes = useNotePages().length > 0;
  const listVisible = useNoteListVisible();
  const createNote = useCreateNote();

  return (
    <div className={styles.screen} data-note-open={pageId !== undefined} data-list={listVisible}>
      <section aria-label="All notes" className={styles.list}>
        <NoteList />
      </section>
      <div className={styles.note}>
        {pageId ? (
          <Outlet />
        ) : (
          <div className={styles.nothing}>
            <div className={styles.status}>
              <SyncStatus />
            </div>
            <p>{hasNotes ? 'Pick a note, or start a new one.' : 'No notes yet.'}</p>
            <Button look="main" onPress={() => void createNote()}>
              New note
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
