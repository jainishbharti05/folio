import { getTitle } from '@folio/document';
import { useState } from 'react';
import * as Y from 'yjs';
import type { History } from './history';

/** For a page that is one drawing. The canvas has a history of its own, so the title has too. */
export function useTitleHistory(doc: Y.Doc): History {
  const [history] = useState((): History => {
    const origin = {};
    const manager = new Y.UndoManager(getTitle(doc), { trackedOrigins: new Set([origin]) });
    return {
      undo: () => manager.undo(),
      redo: () => manager.redo(),
      write: (change) => doc.transact(change, origin),
      endStep: () => manager.stopCapturing(),
    };
  });
  return history;
}
