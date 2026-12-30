import type { PersonWithRole, Role } from '@folio/protocol';
import type { Page, Workspace } from '@folio/sync-client';
import { usePages } from './NotesProvider';
import { useWorkspaces } from './workspaces';

/** The server refuses edits of anyone else. Hiding the tools is only a courtesy. */
export function canEdit({ role }: { role: Role }): boolean {
  return role !== 'viewer';
}

/** Notes from workspaces that this person isn't a member of. */
export function useSharedPages(): Page[] {
  const isMine = useIsMine();
  return usePages().filter((page) => !isMine(page));
}

/** What is listed as a note. The blog has its own list of the posts that were started there. */
export function useNotePages(): Page[] {
  const isBlogPost = useIsBlogPost();
  return usePages().filter((page) => !isBlogPost(page));
}

/** Someone else's post, shared before it is published, is among the shared notes. */
export function useIsBlogPost(): (page: Page) => boolean {
  const isMine = useIsMine();
  return (page) => page.kind === 'post' && isMine(page);
}

function useIsMine(): (page: Page) => boolean {
  const mine = new Set(useWorkspaces().map(({ id }) => id));
  return ({ workspaceId }) => mine.has(workspaceId);
}

const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

/** Everyone who can open a note. The stronger role counts, as it does on the server. */
export function peopleWithAccess(
  page: Pick<Page, 'people'>,
  workspace: Pick<Workspace, 'people'> | undefined,
): PersonWithRole[] {
  const strongest = new Map<string, PersonWithRole>();
  for (const person of [...(workspace?.people ?? []), ...page.people]) {
    const other = strongest.get(person.id);
    if (!other || RANK[other.role] < RANK[person.role]) strongest.set(person.id, person);
  }
  return [...strongest.values()].toSorted((a, b) => a.name.localeCompare(b.name));
}

/** What a role means, in the words of the app. */
export const ROLE_NAMES: Record<Role, string> = {
  viewer: 'Can view',
  editor: 'Can edit',
  owner: 'Owner',
};
