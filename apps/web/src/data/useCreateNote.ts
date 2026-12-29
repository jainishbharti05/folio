import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
import { askToKeepStorage } from './keep-storage';
import { useNotes, usePersonalWorkspace } from './NotesProvider';

/** Makes a note, at the top or inside another one, and opens it. */
export function useCreateNote(): (parentId?: string) => Promise<void> {
  const { list } = useNotes();
  const workspace = usePersonalWorkspace();
  const navigate = useNavigate();

  return useCallback(
    async (parentId) => {
      const pageId = await list.create({
        workspaceId: workspace.id,
        position: { parentId: parentId ?? null, afterId: null },
      });
      askToKeepStorage();
      await navigate({ to: '/notes/$pageId', params: { pageId } });
    },
    [list, workspace.id, navigate],
  );
}
