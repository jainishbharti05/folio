import { useNavigate } from '@tanstack/react-router';
import type { PageKind } from '@folio/sync-client';
import { useCallback } from 'react';
import { askToKeepStorage } from './keep-storage';
import { useNotes, usePersonalWorkspace } from './NotesProvider';

interface NewNote {
  /** The note it goes into. */
  parentId?: string;
  kind?: Exclude<PageKind, 'tasks'>;
}

/** Makes a note or a drawing, at the top or inside another one, and opens it. */
export function useCreateNote(): (choices?: NewNote) => Promise<void> {
  const { list } = useNotes();
  const workspace = usePersonalWorkspace();
  const navigate = useNavigate();

  return useCallback(
    async ({ parentId = null, kind = 'text' } = {}) => {
      const pageId = await list.create({
        workspaceId: workspace.id,
        position: { parentId, afterId: null },
        kind,
      });
      askToKeepStorage();
      await navigate({ to: '/notes/$pageId', params: { pageId } });
    },
    [list, workspace.id, navigate],
  );
}
