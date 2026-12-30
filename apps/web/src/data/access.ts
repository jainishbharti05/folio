import type { Role, Workspace } from '@folio/protocol';
import type { Page } from '@folio/sync-client';
import { useNotes, usePages } from './NotesProvider';

/** The server refuses edits of anyone else. Hiding the tools is only a courtesy. */
export function canEdit({ role }: { role: Role }): boolean {
  return role !== 'viewer';
}

/** The workspace of a note, or undefined if only the note is shared with this person. */
export function useWorkspaceOf(page: Page): Workspace | undefined {
  const { account } = useNotes();
  return account.workspaces.find(({ id }) => id === page.workspaceId);
}

/** Notes from workspaces that this person isn't a member of. */
export function useSharedPages(): Page[] {
  const { account } = useNotes();
  const mine = new Set(account.workspaces.map(({ id }) => id));
  return usePages().filter(({ workspaceId }) => !mine.has(workspaceId));
}

/** What a role means, in the words of the app. */
export const ROLE_NAMES: Record<Role, string> = {
  viewer: 'Can view',
  editor: 'Can edit',
  owner: 'Owner',
};
