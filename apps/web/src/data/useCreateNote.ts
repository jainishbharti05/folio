import { useNavigate } from '@tanstack/react-router';
import type { PageKind } from '@folio/sync-client';
import { useCallback } from 'react';
import { askToKeepStorage } from './keep-storage';
import { useNotes } from './NotesProvider';
import { useWorkspaces } from './workspaces';

interface NewNote {
  /** The note it goes into. */
  parentId?: string;
  /** Where it goes otherwise. Without this, among the person's own notes. */
  workspaceId?: string | undefined;
  kind?: Exclude<PageKind, 'tasks'>;
}

/** Makes a note or a drawing, at the top or inside another one, or a post, and opens it. */
export function useCreateNote(): (choices?: NewNote) => Promise<void> {
  const { list } = useNotes();
  const workspaces = useWorkspaces();
  const navigate = useNavigate();

  return useCallback(
    async ({ parentId = null, workspaceId, kind = 'text' } = {}) => {
      const parent = list.getPages().find(({ id }) => id === parentId);
      const wanted = parent?.workspaceId ?? workspaceId;
      const workspace = workspaces.find(({ id }) => id === wanted) ?? workspaces[0];
      if (!workspace) return;
      const pageId = await list.create({
        workspaceId: workspace.id,
        role: workspace.role,
        position: { parentId, afterId: null },
        kind,
      });
      askToKeepStorage();
      const to = kind === 'post' ? '/blog/$pageId' : '/notes/$pageId';
      await navigate({ to, params: { pageId } });
    },
    [list, workspaces, navigate],
  );
}
