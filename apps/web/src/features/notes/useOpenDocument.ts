import { OpenDocument } from '@folio/sync-client';
import { useEffect, useState } from 'react';
import { useNotes } from '../../data/NotesProvider';

/** `not-here` means the server has the note, but its content has not reached this device. */
export type DocumentState = OpenDocument | 'loading' | 'not-here' | 'unreadable';

/** Opens a note from this device, keeps it in step, and lets go when the screen closes. */
export function useOpenDocument(pageId: string, isReadOnly: boolean): DocumentState {
  const { store, sync } = useNotes();
  const [state, setState] = useState<DocumentState>('loading');

  useEffect(() => {
    let left = false;
    let opening: Promise<OpenDocument | null> | null = null;
    const open = () => {
      const started = OpenDocument.open(store, pageId, { now: () => Date.now(), isReadOnly });
      const isCurrent = () => !left && opening === started;
      opening = started;
      started.then(
        (document) => {
          if (!isCurrent()) return;
          if (!document) opening = null;
          setState(document ?? 'not-here');
        },
        () => {
          if (isCurrent()) setState('unreadable');
        },
      );
    };
    const close = () => {
      void opening?.then((document) => document?.close()).catch(() => undefined);
    };
    const stopListening = store.subscribe((event) => {
      if (!('pageId' in event) || event.pageId !== pageId) return;
      if (event.type === 'content-replaced') {
        // A new document needs a new editor, so the old one goes off the screen first.
        close();
        setState('loading');
        open();
      }
      if (event.type === 'document-updated' && !opening) open();
    });
    open();
    const stopSyncing = sync.watch(pageId);
    return () => {
      left = true;
      stopListening();
      stopSyncing();
      close();
    };
  }, [store, sync, pageId, isReadOnly]);

  return state;
}
