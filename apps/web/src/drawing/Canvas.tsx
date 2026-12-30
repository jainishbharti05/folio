import { describeDrawing, describeElement, type DrawingElement } from '@folio/document';
import type { OpenDocument } from '@folio/sync-client';
import { useEffect, useId, useMemo, type RefObject } from 'react';
import { useOthers } from '../presence/usePresence';
import styles from './Canvas.module.css';
import { ElementView } from './ElementView';
import { OtherPointers } from './OtherPointers';
import { SelectionFrame } from './SelectionFrame';
import { TextField } from './TextField';
import { TOOLS } from './tools';
import { useCanvasInput } from './useCanvasInput';
import {
  useEditorState,
  useShownElements,
  useStoredElements,
  type OpenDrawing,
} from './useDrawingEditor';

interface CanvasProps {
  document: OpenDocument;
  drawing: OpenDrawing;
  canvasRef: RefObject<HTMLDivElement | null>;
  /** Without it, this is only a picture that shows the whole drawing. */
  isActive: boolean;
  /** Escape, when there is nothing left to cancel. */
  onLeave?: (() => void) | undefined;
}

const SLOW_FROM = 2_000;

export function Canvas({ document, drawing, canvasRef, isActive, onLeave }: CanvasProps) {
  const { editor } = drawing;
  const state = useEditorState(editor);
  const stored = useStoredElements(editor);
  const elements = useShownElements(editor, document);
  const others = useOthers(document);
  const input = useCanvasInput(canvasRef, drawing, isActive, onLeave);
  const descriptionId = useId();
  const description = useMemo(() => describeDrawing(stored), [stored]);
  useScreenSize(drawing, canvasRef, isActive);

  const { camera, selection, erasing, writing } = state;
  const selected = elements.filter(({ id }) => selection.has(id));
  const written = elements.find(({ id }) => id === writing);
  const dots = 24 * camera.zoom * (camera.zoom < 0.5 ? 4 : 1);
  const role = isActive
    ? {
        role: 'application',
        tabIndex: 0,
        'aria-label': 'Canvas',
        'aria-describedby': descriptionId,
      }
    : {};

  return (
    <>
      <div
        ref={canvasRef}
        className={styles.canvas}
        data-tool={isActive ? state.tool : undefined}
        style={{
          backgroundSize: `${dots}px ${dots}px`,
          backgroundPosition: `${-camera.x * camera.zoom}px ${-camera.y * camera.zoom}px`,
        }}
        {...role}
        {...input}
      >
        <svg className={styles.layer} aria-hidden>
          <g transform={`scale(${camera.zoom}) translate(${-camera.x} ${-camera.y})`}>
            {elements.map((element) => (
              <ElementView
                key={element.id}
                element={element}
                isLeaving={erasing.has(element.id)}
                isWriting={element.id === writing}
              />
            ))}
          </g>
          {isActive && !editor.isReadOnly && <SelectionFrame selected={selected} state={state} />}
        </svg>
        <OtherPointers others={others} drawingId={editor.drawing.id} camera={camera} />
        {written && (
          <TextField
            key={written.id}
            editor={editor}
            element={written}
            camera={camera}
            onDone={() => canvasRef.current?.focus({ preventScroll: true })}
          />
        )}
        {elements.length === 0 && !written && !editor.isReadOnly && (
          <DrawHere showKeys={isActive} />
        )}
      </div>
      <p id={descriptionId} className={styles.hidden}>
        {description}
      </p>
      <p role="status" className={styles.hidden}>
        {isActive && announce(selected, stored)}
      </p>
      {stored.length >= SLOW_FROM && (
        <p className={styles.slow}>This drawing is getting slow. Consider a second one.</p>
      )}
    </>
  );
}

function announce(selected: readonly DrawingElement[], all: readonly DrawingElement[]): string {
  const [element, ...others] = selected;
  if (!element) return '';
  if (others.length > 0) return `${selected.length} elements selected`;
  const place = all.findIndex(({ id }) => id === element.id) + 1;
  return `${describeElement(element)}, ${place} of ${all.length}`;
}

function DrawHere({ showKeys }: { showKeys: boolean }) {
  return (
    <div className={styles.empty}>
      <p>Draw here</p>
      {showKeys && (
        <ul>
          {TOOLS.filter(({ id }) => id !== 'select' && id !== 'erase' && id !== 'hand').map(
            ({ id, key, name }) => (
              <li key={id}>
                <kbd>{key}</kbd> {name}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

/** Tells the editor how large the canvas is. A picture always shows all of the drawing. */
function useScreenSize(
  { editor }: OpenDrawing,
  canvas: RefObject<HTMLDivElement | null>,
  isActive: boolean,
): void {
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const read = () => {
      editor.setScreen({ w: element.clientWidth, h: element.clientHeight });
      if (!isActive) editor.showAll();
    };
    const observer = new ResizeObserver(read);
    observer.observe(element);
    const stopListening = isActive ? undefined : editor.drawing.subscribe(() => editor.showAll());
    return () => {
      observer.disconnect();
      stopListening?.();
    };
  }, [canvas, editor, isActive]);
}
