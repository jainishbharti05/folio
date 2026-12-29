import { OpenDocument } from '@folio/sync-client';
import { useEffect, useState } from 'react';
import { useNotes } from '../../data/NotesProvider';

export type DocumentState = OpenDocument | 'loading' | 'missing' | 'unreadable';

/** Opens a note from this device and lets go of it when the screen closes. */
export function useOpenDocument(pageId: string): DocumentState {
  const { store } = useNotes();
  const [state, setState] = useState<DocumentState>('loading');

  useEffect(() => {
    const opening = OpenDocument.open(store, pageId, { now: () => Date.now() });
    let left = false;
    opening.then(
      (document) => {
        if (!left) setState(document ?? 'missing');
      },
      () => {
        if (!left) setState('unreadable');
      },
    );
    return () => {
      left = true;
      void opening.then((document) => document?.close()).catch(() => undefined);
    };
  }, [store, pageId]);

  return state;
}
