import type { OpenDocument } from '@folio/sync-client';
import { DRAWING_ID } from '@folio/document/content';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { createContext, use, useEffect, useState } from 'react';
import { Button } from 'react-aria-components';
import { DrawingBoard } from '../../../drawing/DrawingBoard';
import { useOpenDrawing, type OpenDrawing } from '../../../drawing/useDrawingEditor';
import type { NoteDrawings } from './block-data';

interface NoteDrawingsTools {
  document: OpenDocument;
  drawings: NoteDrawings;
}

export const NoteDrawingsContext = createContext<NoteDrawingsTools | null>(null);

/** A picture of the drawing in the note. Clicking it brings the tools. */
export function DrawingView({ node, editor, getPos }: NodeViewProps) {
  const tools = use(NoteDrawingsContext);
  if (!tools) throw new Error('DrawingView needs a NoteDrawingsContext above it.');
  const { document, drawings } = tools;
  const drawingId = (node.attrs[DRAWING_ID] as string | null) ?? '';
  const drawing = useOpenDrawing(document, drawingId);
  const [isActive, setIsActive] = useState(() => drawings.isStarted(drawingId));

  useEffect(() => drawings.forgetStarted(drawingId), [drawings, drawingId]);

  useEffect(() => {
    if (!isActive) return;
    const close = () => setIsActive(false);
    editor.on('focus', close);
    return () => {
      editor.off('focus', close);
    };
  }, [editor, isActive]);

  const goOnBelow = () => {
    setIsActive(false);
    const position = getPos();
    if (position === undefined) return;
    const after = position + node.nodeSize;
    // A note may end with a drawing. Then there has to be a line to go on writing in.
    if (after >= editor.state.doc.content.size) {
      editor.chain().insertContentAt(after, { type: 'paragraph' }).focus('end').run();
    } else editor.commands.focus(after + 1);
  };

  return (
    <NodeViewWrapper className="drawing" data-active={isActive} contentEditable={false}>
      {drawing && (
        <DrawingBoard
          document={document}
          drawing={drawing}
          isActive={isActive}
          takesFocus
          onLeave={goOnBelow}
        />
      )}
      {isActive ? (
        <Button className="drawing-done" onPress={goOnBelow}>
          Done
        </Button>
      ) : (
        drawing && <OpenButton drawing={drawing} onPress={() => setIsActive(true)} />
      )}
    </NodeViewWrapper>
  );
}

function OpenButton({ drawing, onPress }: { drawing: OpenDrawing; onPress: () => void }) {
  return (
    <button
      type="button"
      className="drawing-open"
      aria-label="Edit drawing"
      onClick={() => {
        drawing.editor.select([]);
        onPress();
      }}
    />
  );
}
