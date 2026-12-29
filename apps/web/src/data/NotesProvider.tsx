import { randomCover } from '@folio/document';
import type { Account, Workspace } from '@folio/protocol';
import { LocalStore, PageList, type Page } from '@folio/sync-client';
import {
  createContext,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

export interface Notes {
  account: Account;
  store: LocalStore;
  list: PageList;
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
  const [notes, setNotes] = useState<Pick<Notes, 'store' | 'list'> | 'unavailable' | null>(null);
  const userId = account.user.id;

  useEffect(() => {
    let left = false;
    let close = () => {
      left = true;
    };
    const open = async () => {
      const store = await LocalStore.open(userId);
      const list = await PageList.open(store, {
        newId: () => crypto.randomUUID(),
        now: () => Date.now(),
        newCover: () => randomCover(Math.random),
      });
      const release = () => {
        list.close();
        store.close();
      };
      if (left) {
        release();
        return;
      }
      close = release;
      setNotes({ store, list });
    };
    open().catch(() => setNotes('unavailable'));
    return () => close();
  }, [userId]);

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

export function usePersonalWorkspace(): Workspace {
  const { account } = useNotes();
  const personal = account.workspaces.find((workspace) => workspace.kind === 'personal');
  if (!personal) throw new Error('Every account has a personal workspace.');
  return personal;
}
