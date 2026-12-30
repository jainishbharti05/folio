import type { DrawingElement } from '@folio/document';
import type { OpenDocument } from '@folio/sync-client';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useOthers } from '../presence/usePresence';
import { DrawingEditor } from './drawing-editor';
import type { EditorState } from './editor-state';
import { LiveSharing, withLiveChanges } from './live-sharing';
import { measureText } from './measure-text';
import { StoredDrawing } from './stored-drawing';

export interface OpenDrawing {
  editor: DrawingEditor;
  sharing: LiveSharing;
}

/** Null for a moment, until the drawing has been read. */
export function useOpenDrawing(document: OpenDocument, drawingId: string): OpenDrawing | null {
  const [drawing, setDrawing] = useState<OpenDrawing | null>(null);
  useEffect(() => {
    const editor = new DrawingEditor(new StoredDrawing(document.doc, drawingId), {
      newId: () => crypto.randomUUID(),
      measure: measureText,
      isReadOnly: document.isReadOnly,
    });
    const sharing = new LiveSharing(editor, document.presence);
    let left = false;
    queueMicrotask(() => {
      if (!left) setDrawing({ editor, sharing });
    });
    return () => {
      left = true;
      sharing.close();
      editor.close();
    };
  }, [document, drawingId]);
  return drawing;
}

export function useEditorState(editor: DrawingEditor): EditorState {
  return useSyncExternalStore(editor.subscribe, editor.getState);
}

export function useStoredElements(editor: DrawingEditor): readonly DrawingElement[] {
  return useSyncExternalStore(editor.drawing.subscribe, editor.drawing.getElements);
}

/** Stored elements with everyone's unfinished changes, from back to front. */
export function useShownElements(
  editor: DrawingEditor,
  document: OpenDocument,
): readonly DrawingElement[] {
  const stored = useStoredElements(editor);
  const others = useOthers(document);
  const { live } = useEditorState(editor);
  return useMemo(
    () => withLiveChanges(stored, editor.drawing.id, others, live),
    [stored, editor, others, live],
  );
}
