import { childrenOf, sortKeyAfter, type Page } from '@folio/sync-client';
import { useNavigate, useParams } from '@tanstack/react-router';
import { teamApi } from '../../data/api';
import { useIsBlogPost, useNotePages } from '../../data/access';
import { useNotes } from '../../data/NotesProvider';
import { useRemovePage } from '../../data/useRemovePage';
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
  const pages = useNotePages();
  const navigate = useNavigate();
  const showNotice = useNotice();
  const removePage = useRemovePage();
  const isPost = useIsBlogPost()(page);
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
      await removePage(page);
      if (openPageId && !list.getPages().some((candidate) => candidate.id === openPageId)) {
        await navigate({ to: isPost ? '/blog' : '/notes' });
      }
    },
  };
}
