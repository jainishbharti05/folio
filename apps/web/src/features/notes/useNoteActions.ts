import { childrenOf, sortKeyAfter, type Page } from '@folio/sync-client';
import { useNavigate, useParams } from '@tanstack/react-router';
import { teamApi } from '../../data/api';
import { useNotes, usePages } from '../../data/NotesProvider';
import { pageTitle } from '../../data/page-title';
import { useNotice } from '../../design/Notice';

/** Inside a note, or at the top of a workspace. */
export interface Destination {
  workspaceId: string;
  parentId: string | null;
}

export interface NoteActions {
  /** Undefined when the note is already first, or last. */
  moveUp: (() => Promise<boolean>) | undefined;
  moveDown: (() => Promise<boolean>) | undefined;
  moveTo: (destination: Destination) => Promise<void>;
  remove: () => Promise<void>;
}

export function useNoteActions(page: Page): NoteActions {
  const { list, sync } = useNotes();
  const pages = usePages();
  const navigate = useNavigate();
  const showNotice = useNotice();
  const { pageId: openPageId } = useParams({ strict: false });

  const siblings = childrenOf(pages, page.parentId).filter(
    ({ workspaceId }) => workspaceId === page.workspaceId,
  );
  const index = siblings.findIndex((sibling) => sibling.id === page.id);
  const { parentId } = page;

  return {
    moveUp:
      index > 0
        ? () => list.move(page.id, { parentId, afterId: siblings[index - 2]?.id ?? null })
        : undefined,
    moveDown:
      index < siblings.length - 1
        ? () => list.move(page.id, { parentId, afterId: siblings[index + 1]?.id ?? null })
        : undefined,
    moveTo: async ({ workspaceId, parentId: newParentId }) => {
      if (workspaceId === page.workspaceId) {
        await list.move(page.id, { parentId: newParentId, afterId: null });
        return;
      }
      // Who can open it changes, so the server decides, and the list follows its answer.
      const others = childrenOf(pages, null).filter((other) => other.workspaceId === workspaceId);
      try {
        await teamApi.moveNote(page.id, { workspaceId, sortKey: sortKeyAfter(others, null) });
        sync.retryNow();
      } catch {
        showNotice({ text: "Couldn't move the note. It's still where it was." });
      }
    },
    remove: async () => {
      await list.delete(page.id);
      showNotice({
        text: `Deleted "${pageTitle(page)}"`,
        action: { label: 'Undo', run: () => void list.restore(page.id) },
      });
      if (openPageId && !list.getPages().some((candidate) => candidate.id === openPageId)) {
        await navigate({ to: '/notes' });
      }
    },
  };
}
