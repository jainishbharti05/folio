import { useState } from 'react';
import { useNotePages } from '../data/access';
import { pageTitle } from '../data/page-title';
import { useWorkspaces } from '../data/workspaces';
import { Button } from '../design/Button';
import { Cover } from '../design/Cover';
import { Dialog } from '../design/Dialog';
import { Button as RowButton } from 'react-aria-components';
import styles from './ChooseNoteDialog.module.css';

interface ChooseNoteDialogProps {
  onChoose: (pageId: string) => void;
  onClose: () => void;
}

/** Offers the notes that aren't posts yet. The note stays where it is, and its post is a copy. */
export function ChooseNoteDialog({ onChoose, onClose }: ChooseNoteDialogProps) {
  const workspaces = useWorkspaces();
  const [search, setSearch] = useState('');
  const notes = useNotePages()
    .filter(({ role, post }) => role === 'owner' && !post)
    .toSorted((a, b) => b.updatedAt - a.updatedAt);
  const words = search.trim().toLocaleLowerCase();
  const found = notes.filter((page) => pageTitle(page).toLocaleLowerCase().includes(words));

  return (
    <Dialog
      title="Publish a note"
      isOpen
      onClose={onClose}
      actions={<Button onPress={onClose}>Cancel</Button>}
    >
      <p>Readers get a copy. The note stays among your notes.</p>
      {notes.length === 0 && <p>You have no notes that aren&apos;t posts already.</p>}
      {notes.length > 0 && (
        <input
          type="search"
          className={styles.search}
          aria-label="Find a note"
          placeholder="Find a note"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      )}
      <ul className={styles.notes} aria-label="Notes">
        {found.map((page) => (
          <li key={page.id}>
            <RowButton className={styles.note ?? ''} onPress={() => onChoose(page.id)}>
              <Cover cover={page.cover} className={styles.cover} />
              <span className={styles.title}>{pageTitle(page)}</span>
              <span className={styles.place}>
                {workspaces.find(({ id }) => id === page.workspaceId)?.name}
              </span>
            </RowButton>
          </li>
        ))}
      </ul>
      {notes.length > 0 && found.length === 0 && <p role="status">No note has that title.</p>}
    </Dialog>
  );
}
