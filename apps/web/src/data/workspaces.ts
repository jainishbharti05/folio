import { DEFAULT_COVER } from '@folio/document';
import type { Page, Workspace } from '@folio/sync-client';
import { useMemo, useSyncExternalStore } from 'react';
import { useNotes, usePersonalWorkspace } from './NotesProvider';

/** The workspaces this person is in, from this device: their own first, then teams by name. */
export function useWorkspaces(): readonly Workspace[] {
  const { workspaces } = useNotes();
  const stored = useSyncExternalStore(workspaces.subscribe, workspaces.getWorkspaces);
  const own = useOwnWorkspace();
  // Until the first answer of the server, only the account says which workspace there is.
  return useMemo(() => (stored.length > 0 ? stored : [own]), [stored, own]);
}

function useOwnWorkspace(): Workspace {
  const { user } = useNotes().account;
  const { id, name } = usePersonalWorkspace();
  return useMemo(() => {
    const people = [{ id: user.id, name: user.name, role: 'owner' as const }];
    return { id, name, kind: 'personal', role: 'owner', cover: DEFAULT_COVER, people };
  }, [id, name, user.id, user.name]);
}

export function useTeams(): readonly Workspace[] {
  const workspaces = useWorkspaces();
  return useMemo(() => workspaces.filter(({ kind }) => kind === 'team'), [workspaces]);
}

/** Undefined if this person isn't in it, for example because only one of its notes is shared. */
export function useWorkspace(id: string): Workspace | undefined {
  return useWorkspaces().find((workspace) => workspace.id === id);
}

export function useWorkspaceOf(page: Page): Workspace | undefined {
  return useWorkspace(page.workspaceId);
}
