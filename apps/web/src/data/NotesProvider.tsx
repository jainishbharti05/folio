import { randomCover } from '@folio/document';
import type { Account, Workspace } from '@folio/protocol';
import {
  Images,
  openLocalStore,
  PageList,
  RefusedPages,
  SyncEngine,
  TaskIndex,
  WorkspaceList,
  type DeletedPage,
  type LocalStore,
  type Page,
  type RefusedPage,
} from '@folio/sync-client';
import {
  createContext,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { openSyncSocket, syncApi } from './api';

export interface Notes {
  account: Account;
  store: LocalStore;
  list: PageList;
  tasks: TaskIndex;
  sync: SyncEngine;
  images: Images;
  refused: RefusedPages;
  workspaces: WorkspaceList;
}

const NotesContext = createContext<Notes | null>(null);

interface NotesProviderProps {
  account: Account;
  /** Shown if the browser refuses to open its storage, as some private windows do. */
  unavailable: ReactNode;
  children: ReactNode;
}

/** Opens this account's notes on the device. Nothing here waits for the network. */
export function NotesProvider({ account, unavailable, children }: NotesProviderProps) {
  const [notes, setNotes] = useState<Omit<Notes, 'account'> | 'unavailable' | null>(null);
  const userId = account.user.id;
  const personalWorkspaceId = findPersonalWorkspace(account).id;

  useEffect(() => {
    let left = false;
    let close = () => {
      left = true;
    };
    const open = async () => {
      const store = await openLocalStore(userId, localStorage);
      const tools = { newId: () => crypto.randomUUID(), now: () => Date.now() };
      const list = await PageList.open(store, {
        ...tools,
        newCover: () => randomCover(Math.random),
      });
      const refused = await RefusedPages.open(store, { ...tools, personalWorkspaceId });
      const tasks = await TaskIndex.open(store);
      const workspaces = await WorkspaceList.open(store);
      const sync = new SyncEngine({
        store,
        api: syncApi,
        openSocket: openSyncSocket,
        ...tools,
        random: Math.random,
        onError: (error) => console.warn('Syncing stopped and will start again.', error),
      });
      const release = () => {
        sync.stop();
        list.close();
        tasks.close();
        refused.close();
        workspaces.close();
        store.close();
      };
      if (left) {
        release();
        return;
      }
      close = release;
      sync.start();
      const images = new Images(store, syncApi, () => Date.now());
      setNotes({ store, list, tasks, sync, images, refused, workspaces });
    };
    open().catch(() => setNotes('unavailable'));
    return () => close();
  }, [userId, personalWorkspaceId]);

  const sync = notes && notes !== 'unavailable' ? notes.sync : null;
  useEffect(() => (sync ? followBrowser(sync) : undefined), [sync]);

  if (notes === 'unavailable') return unavailable;
  if (!notes) return null;
  return <NotesContext value={{ account, ...notes }}>{children}</NotesContext>;
}

export function useNotes(): Notes {
  const notes = use(NotesContext);
  if (!notes) throw new Error('useNotes needs a NotesProvider above it.');
  return notes;
}

export function usePages(): readonly Page[] {
  const { list } = useNotes();
  return useSyncExternalStore(list.subscribe, list.getPages);
}

/** What can be restored, the latest first. */
export function useDeletedPages(): readonly DeletedPage[] {
  const { list } = useNotes();
  return useSyncExternalStore(list.subscribe, list.getDeletedPages);
}

/** Notes with edits that the server refused, until the person decides about them. */
export function useRefusedPages(): readonly RefusedPage[] {
  const { refused } = useNotes();
  return useSyncExternalStore(refused.subscribe, refused.getPages);
}

export function usePersonalWorkspace(): Workspace {
  const { account } = useNotes();
  return findPersonalWorkspace(account);
}

function findPersonalWorkspace(account: Account): Workspace {
  const personal = account.workspaces.find((workspace) => workspace.kind === 'personal');
  if (!personal) throw new Error('Every account has a personal workspace.');
  return personal;
}

/** Tries at once when the network or the person comes back, instead of at the next retry. */
function followBrowser(sync: SyncEngine): () => void {
  const listening = new AbortController();
  const { signal } = listening;
  const onNetwork = () => sync.setNetwork(navigator.onLine);
  onNetwork();
  window.addEventListener('online', onNetwork, { signal });
  window.addEventListener('offline', onNetwork, { signal });
  document.addEventListener('visibilitychange', () => !document.hidden && sync.retryNow(), {
    signal,
  });
  return () => listening.abort();
}
