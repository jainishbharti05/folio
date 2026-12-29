import { OpenDocument } from '@folio/sync-client';
import { useEffect, useState } from 'react';
import { useNotes } from '../../data/NotesProvider';

/** `not-here` means the server has the note, but its content has not reached this device. */
export type DocumentState = OpenDocument | 'loading' | 'not-here' | 'unreadable';

/** Opens a note from this device, keeps it in step, and lets go when the screen closes. */
export function useOpenDocument(pageId: string): DocumentState {
  const { store, sync } = useNotes();
  const [state, setState] = useState<DocumentState>('loading');

  useEffect(() => {
    let left = false;
    let opening: Promise<OpenDocument | null> | null = null;
    const open = () => {
      opening = OpenDocument.open(store, pageId, { now: () => Date.now() });
      opening.then(
        (document) => {
          if (!left) setState(document ?? 'not-here');
          if (!document) opening = null;
        },
        () => {
          if (!left) setState('unreadable');
        },
      );
    };
    const stopListening = store.subscribe((event) => {
      const isContent = event.type === 'document-updated' && event.pageId === pageId;
      if (isContent && !opening) open();
    });
    open();
    const stopSyncing = sync.watch(pageId);
    return () => {
      left = true;
      stopListening();
      stopSyncing();
      void opening?.then((document) => document?.close()).catch(() => undefined);
    };
  }, [store, sync, pageId]);

  return state;
}
