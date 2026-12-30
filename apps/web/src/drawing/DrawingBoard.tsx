import type { OpenDocument } from '@folio/sync-client';
import { useCallback, useEffect, useRef, type KeyboardEvent } from 'react';
import { Canvas } from './Canvas';
import { DrawingTools, ZoomTools } from './DrawingTools';
import { pressKeyInTools } from './keys';
import type { OpenDrawing } from './useDrawingEditor';

interface DrawingBoardProps {
  document: OpenDocument;
  drawing: OpenDrawing;
  /** False shows the drawing as a picture, without tools. */
  isActive?: boolean;
  /** Puts the focus on the canvas as soon as it can be drawn on. */
  takesFocus?: boolean;
  onLeave?: () => void;
}

/** The canvas with its tools. Fills the nearest positioned element. */
export function DrawingBoard({
  document,
  drawing,
  isActive = true,
  takesFocus = false,
  onLeave,
}: DrawingBoardProps) {
  const canvas = useRef<HTMLDivElement>(null);
  const focusCanvas = useCallback(() => canvas.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (isActive && takesFocus) focusCanvas();
  }, [isActive, takesFocus, focusCanvas]);

  const pressInTools = (event: KeyboardEvent<HTMLDivElement>) => {
    // An open menu is elsewhere in the page, though its events pass through here.
    const isInMenu = !event.currentTarget.contains(event.target as Node);
    if (isInMenu || !pressKeyInTools(drawing.editor, event)) return;
    event.preventDefault();
    focusCanvas();
  };

  return (
    <>
      <Canvas
        document={document}
        drawing={drawing}
        canvasRef={canvas}
        isActive={isActive}
        onLeave={onLeave}
      />
      {isActive && (
        <div onKeyDown={pressInTools}>
          <ZoomTools editor={drawing.editor} canvas={canvas} />
          {!document.isReadOnly && <DrawingTools editor={drawing.editor} canvas={canvas} />}
        </div>
      )}
    </>
  );
}
