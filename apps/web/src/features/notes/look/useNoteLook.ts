import { changeLook, getLook, readLook, type NoteLook } from '@folio/document';
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type * as Y from 'yjs';

/** The look of a note, up to date with changes from other tabs and people. */
export function useNoteLook(doc: Y.Doc): [NoteLook, (change: Partial<NoteLook>) => void] {
  // React compares snapshots by identity, and equal text is the same value.
  const stored = useSyncExternalStore(
    useCallback(
      (listener) => {
        const look = getLook(doc);
        look.observe(listener);
        return () => look.unobserve(listener);
      },
      [doc],
    ),
    () => JSON.stringify(readLook(doc)),
  );
  const look = useMemo(() => JSON.parse(stored) as NoteLook, [stored]);
  const change = useCallback((next: Partial<NoteLook>) => changeLook(doc, next), [doc]);
  return [look, change];
}
