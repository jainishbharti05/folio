import type { Editor } from '@tiptap/core';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { useMemo } from 'react';
import type * as Y from 'yjs';
import type { History } from '../history';
import { undoManagerOf } from './tasks';

/** One history for the title, the text and the tasks, in the order things were changed. */
export function useNoteHistory(editor: Editor | null, doc: Y.Doc): History {
  return useMemo(
    () => ({
      undo: () => editor?.commands.undo(),
      redo: () => editor?.commands.redo(),
      write: (change) => doc.transact(change, ySyncPluginKey),
      endStep: () => {
        if (editor) undoManagerOf(editor)?.stopCapturing();
      },
    }),
    [editor, doc],
  );
}
