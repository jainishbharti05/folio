import type { OpenDocument, Other } from '@folio/sync-client';
import { useEffect, useSyncExternalStore } from 'react';
import { useNotes } from '../data/NotesProvider';

const NOBODY: readonly Other[] = [];

/** Everyone else who has this page open now. */
export function useOthers(document: OpenDocument | null): readonly Other[] {
  return useSyncExternalStore(
    document?.presence.subscribe ?? subscribeToNothing,
    document?.presence.getOthers ?? (() => NOBODY),
  );
}
const subscribeToNothing = () => () => undefined;

/** Shows others that this person is here, for as long as they can see the page. */
export function useSharedPresence(document: OpenDocument | null): void {
  const { sync } = useNotes();
  useEffect(() => {
    if (!document) return;
    const { pageId, presence } = document;
    const follow = () => presence.setVisible(!window.document.hidden);
    follow();
    window.document.addEventListener('visibilitychange', follow);
    const stopSharing = sync.sharePresence(pageId, presence);
    return () => {
      window.document.removeEventListener('visibilitychange', follow);
      stopSharing();
    };
  }, [sync, document]);
}
