import type { PageState, SyncStatus } from '@folio/sync-client';
import { useSyncExternalStore } from 'react';
import { useNotes } from './NotesProvider';

export function useSyncStatus(): SyncStatus {
  const { sync } = useNotes();
  return useSyncExternalStore(sync.subscribe, sync.getStatus);
}

/** How far one open note is, or without a note, everything on this device. */
export function useSyncProgress(pageId?: string): PageState {
  const { sync } = useNotes();
  return useSyncExternalStore(sync.subscribe, () => {
    if (pageId !== undefined) return sync.getPageState(pageId);
    const { lastSyncedAt, unsentPages } = sync.getStatus();
    return lastSyncedAt !== null && unsentPages.size === 0 ? 'synced' : 'syncing';
  });
}
