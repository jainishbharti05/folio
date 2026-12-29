import type { Page } from '@folio/sync-client';
import { ArrowDown, ArrowUp, Ellipsis, FilePlus, FolderInput, PenLine, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { IconButton } from '../../design/Button';
import { Menu, MenuItem } from '../../design/Menu';
import { MoveDialog } from './MoveDialog';
import { useNoteActions } from './useNoteActions';

/** Everything you can do to a note, in the sidebar and in the note's header. */
export function NoteMenu({ page }: { page: Page }) {
  const createNote = useCreateNote();
  const { moveUp, moveDown, moveInto, remove } = useNoteActions(page);
  const [moving, setMoving] = useState(false);

  return (
    <>
      <Menu
        label={`Actions for ${pageTitle(page)}`}
        trigger={
          <IconButton label={`Actions for ${pageTitle(page)}`}>
            <Ellipsis size={18} aria-hidden />
          </IconButton>
        }
      >
        <MenuItem
          icon={<FilePlus size={18} />}
          onAction={() => void createNote({ parentId: page.id })}
        >
          New note inside
        </MenuItem>
        <MenuItem
          icon={<PenLine size={18} />}
          onAction={() => void createNote({ parentId: page.id, kind: 'drawing' })}
        >
          New drawing inside
        </MenuItem>
        <MenuItem
          icon={<ArrowUp size={18} />}
          isDisabled={!moveUp}
          onAction={() => void moveUp?.()}
        >
          Move up
        </MenuItem>
        <MenuItem
          icon={<ArrowDown size={18} />}
          isDisabled={!moveDown}
          onAction={() => void moveDown?.()}
        >
          Move down
        </MenuItem>
        <MenuItem icon={<FolderInput size={18} />} onAction={() => setMoving(true)}>
          Move into another note
        </MenuItem>
        <MenuItem icon={<Trash2 size={18} />} danger onAction={() => void remove()}>
          Delete
        </MenuItem>
      </Menu>
      <MoveDialog
        page={page}
        isOpen={moving}
        onClose={() => setMoving(false)}
        onMove={(parentId) => {
          setMoving(false);
          void moveInto(parentId);
        }}
      />
    </>
  );
}
