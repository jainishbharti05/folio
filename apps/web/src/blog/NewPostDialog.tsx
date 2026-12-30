import { useState } from 'react';
import { usePages } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { useCreateNote } from '../data/useCreateNote';
import { useWorkspaces } from '../data/workspaces';
import { Button } from '../design/Button';
import { Cover } from '../design/Cover';
import { Dialog } from '../design/Dialog';
import { NewItemRow } from '../design/NewItemRow';
import { Button as RowButton } from 'react-aria-components';
import styles from './NewPostDialog.module.css';

interface NewPostDialogProps {
  onChoose: (pageId: string) => void;
  onClose: () => void;
}

/** A post is an ordinary note, so this offers the ones that aren't posts yet. */
export function NewPostDialog({ onChoose, onClose }: NewPostDialogProps) {
  const createNote = useCreateNote();
  const workspaces = useWorkspaces();
  const [search, setSearch] = useState('');
  const notes = usePages()
    .filter(({ role, post }) => role === 'owner' && !post)
    .toSorted((a, b) => b.updatedAt - a.updatedAt);
  const words = search.trim().toLocaleLowerCase();
  const found = notes.filter((page) => pageTitle(page).toLocaleLowerCase().includes(words));

  return (
    <Dialog
      title="New post"
      isOpen
      onClose={onClose}
      actions={<Button onPress={onClose}>Cancel</Button>}
    >
      <p>A post is a copy of a note. Pick the note to publish.</p>
      <NewItemRow
        label="Write a new note first"
        onPress={() => {
          onClose();
          void createNote();
        }}
      />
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
