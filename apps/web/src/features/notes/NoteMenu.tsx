import type { Page } from '@folio/sync-client';
import {
  ArrowDown,
  ArrowUp,
  BookOpenText,
  BookX,
  Ellipsis,
  FilePlus,
  FolderInput,
  LogOut,
  PenLine,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useBlogDialogs } from '../../blog/BlogDialogs';
import { canEdit, useIsBlogPost } from '../../data/access';
import { useNotes } from '../../data/NotesProvider';
import { useWorkspaceOf } from '../../data/workspaces';
import { pageTitle } from '../../data/page-title';
import { useCreateNote } from '../../data/useCreateNote';
import { IconButton } from '../../design/Button';
import { Menu, MenuItem } from '../../design/Menu';
import { useNotice } from '../../design/Notice';
import { LeaveDialog } from '../../sharing/LeaveDialog';
import { MoveDialog } from './MoveDialog';
import { useNoteActions } from './useNoteActions';

/** Everything you can do to a note, in the sidebar and in the note's header. */
export function NoteMenu({ page }: { page: Page }) {
  const workspace = useWorkspaceOf(page);
  if (!workspace) return <GuestMenu page={page} />;
  // Where a note goes in its workspace is up to the people who can write there.
  if (!canEdit(workspace)) {
    return (
      <ActionsMenu page={page}>
        <PinItem page={page} />
      </ActionsMenu>
    );
  }
  return <MemberMenu page={page} />;
}

/** For a note that is shared on its own. Its place belongs to the workspace it is from. */
function GuestMenu({ page }: { page: Page }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <>
      <ActionsMenu page={page}>
        <PinItem page={page} />
        <MenuItem icon={<LogOut size={18} />} danger onAction={() => setLeaving(true)}>
          Leave this note
        </MenuItem>
      </ActionsMenu>
      {leaving && (
        <LeaveDialog
          place={{ type: 'page', id: page.id }}
          name={pageTitle(page)}
          onClose={() => setLeaving(false)}
        >
          It goes from your list and from this device. An owner of the note can invite you again.
        </LeaveDialog>
      )}
    </>
  );
}

function ActionsMenu({ page, children }: { page: Page; children: ReactNode }) {
  const label = `Actions for ${pageTitle(page)}`;
  return (
    <Menu
      label={label}
      trigger={
        <IconButton label={label}>
          <Ellipsis size={18} aria-hidden />
        </IconButton>
      }
    >
      {children}
    </Menu>
  );
}

/** A pin is personal, so everyone who can open the note has this. */
function PinItem({ page }: { page: Page }) {
  const { list } = useNotes();
  const showNotice = useNotice();
  const { isPinned } = page;
  const change = async () => {
    await list.setPinned(page.id, !isPinned);
    // The list may not be on the screen.
    if (!isPinned) showNotice({ text: `Pinned "${pageTitle(page)}" to the top of Notes` });
  };
  return (
    <MenuItem
      icon={isPinned ? <PinOff size={18} /> : <Pin size={18} />}
      onAction={() => void change()}
    >
      {isPinned ? 'Unpin' : 'Pin to top'}
    </MenuItem>
  );
}

function MemberMenu({ page }: { page: Page }) {
  const createNote = useCreateNote();
  const { moveUp, moveDown, moveTo, remove } = useNoteActions(page);
  const [moving, setMoving] = useState(false);
  const { publish, unpublish } = useBlogDialogs();
  // A post has no place among the notes.
  const isBlogPost = useIsBlogPost()(page);
  const isPublic = page.post?.status === 'published';

  return (
    <>
      <ActionsMenu page={page}>
        {!isBlogPost && (
          <>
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
            <PinItem page={page} />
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
              Move somewhere else
            </MenuItem>
          </>
        )}
        {page.role === 'owner' && (
          <MenuItem icon={<BookOpenText size={18} />} onAction={() => publish(page.id)}>
            {isPublic ? 'Republish' : isBlogPost ? 'Publish' : 'Publish to blog'}
          </MenuItem>
        )}
        {isPublic && (
          <MenuItem icon={<BookX size={18} />} onAction={() => unpublish(page.id)}>
            Unpublish
          </MenuItem>
        )}
        <MenuItem icon={<Trash2 size={18} />} danger onAction={() => void remove()}>
          Delete
        </MenuItem>
      </ActionsMenu>
      {moving && (
        <MoveDialog
          page={page}
          onClose={() => setMoving(false)}
          onMove={(destination) => {
            setMoving(false);
            void moveTo(destination);
          }}
        />
      )}
    </>
  );
}
