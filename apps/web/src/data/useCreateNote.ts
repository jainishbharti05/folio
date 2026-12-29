import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';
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
      askToKeepNotes();
      await navigate({ to: '/notes/$pageId', params: { pageId } });
    },
    [list, workspace.id, navigate],
  );
}

/**
 * Browsers may clear a site's storage when the disk is full. This asks for an exception, once
 * there is something to lose. A no changes nothing, and edits that synced are on the server.
 */
function askToKeepNotes(): void {
  if (!('storage' in navigator)) return;
  navigator.storage.persist().catch(() => undefined);
}
