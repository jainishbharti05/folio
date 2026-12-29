import type { Point } from '@folio/document';
import { useEffect, useRef, type PointerEvent, type RefObject } from 'react';
import { toCanvas } from './camera';
import { pressKey } from './keys';
import type { OpenDrawing } from './useDrawingEditor';

const MIDDLE_BUTTON = 1;
/** One notch of a mouse wheel is about 100. */
const ZOOM_PER_WHEEL = 0.0035;

/** Mouse, pen, fingers, wheel and keyboard, for the element that is the canvas. */
export function useCanvasInput(
  canvas: RefObject<HTMLDivElement | null>,
  { editor, sharing }: OpenDrawing,
  isActive: boolean,
  onLeave: (() => void) | undefined,
) {
  const fingers = useRef(new Map<number, Point>());
  const spaceDown = useRef(false);

  const pointOf = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const { left = 0, top = 0 } = canvas.current?.getBoundingClientRect() ?? {};
    return { x: clientX - left, y: clientY - top };
  };

  useEffect(() => {
    const element = canvas.current;
    if (!element || !isActive) return;
    const handle = (event: WheelEvent) => {
      event.preventDefault();
      const { left, top } = element.getBoundingClientRect();
      // Pinching on a trackpad arrives as a wheel with Ctrl.
      if (event.ctrlKey || event.metaKey) {
        const at = { x: event.clientX - left, y: event.clientY - top };
        editor.zoomBy(Math.exp(-event.deltaY * ZOOM_PER_WHEEL), at);
      } else if (event.shiftKey && event.deltaX === 0) {
        editor.panBy({ x: -event.deltaY, y: 0 });
      } else {
        editor.panBy({ x: -event.deltaX, y: -event.deltaY });
      }
    };
    // React's own wheel listeners can't stop the page from scrolling.
    element.addEventListener('wheel', handle, { passive: false });
    return () => element.removeEventListener('wheel', handle);
  }, [canvas, editor, isActive]);

  const lift = (event: PointerEvent) => {
    fingers.current.delete(event.pointerId);
  };

  if (!isActive) return {};
  return {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
      if (event.target instanceof HTMLTextAreaElement) return;
      if (event.button !== 0 && event.button !== MIDDLE_BUTTON) return;
      event.preventDefault();
      canvas.current?.focus({ preventScroll: true });
      canvas.current?.setPointerCapture(event.pointerId);
      const at = pointOf(event);
      if (event.pointerType === 'touch') {
        fingers.current.set(event.pointerId, at);
        if (fingers.current.size > 1) {
          editor.cancel();
          return;
        }
      }
      editor.press(at, {
        shift: event.shiftKey,
        touch: event.pointerType === 'touch',
        pan: event.button === MIDDLE_BUTTON || spaceDown.current,
      });
    },
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
      const at = pointOf(event);
      if (fingers.current.size > 1) {
        const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
        const before = fingers.current.get(event.pointerId);
        if (other && before) pinch(editor, other, before, at);
        fingers.current.set(event.pointerId, at);
        return;
      }
      if (event.pointerType === 'touch') fingers.current.set(event.pointerId, at);
      sharing.pointAt(toCanvas(editor.getState().camera, at));
      // Pens report more often than the screen draws.
      const all = event.nativeEvent.getCoalescedEvents();
      for (const each of all.length > 0 ? all : [event]) {
        editor.moveTo(pointOf(each), event.shiftKey);
      }
    },
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => {
      lift(event);
      if (editor.isBusy()) editor.release(pointOf(event));
      if (event.pointerType === 'touch') sharing.pointAt(null);
    },
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => {
      lift(event);
      editor.cancel();
    },
    onPointerLeave: () => sharing.pointAt(null),
    onDoubleClick: (event: PointerEvent<HTMLDivElement> | React.MouseEvent<HTMLDivElement>) => {
      if (event.target instanceof HTMLTextAreaElement) return;
      if (editor.getState().tool === 'select') editor.writeAt(pointOf(event));
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === ' ') {
        spaceDown.current = true;
        event.preventDefault();
      } else if (pressKey(editor, event)) {
        event.preventDefault();
        event.stopPropagation();
      } else if (event.key === 'Escape') onLeave?.();
    },
    onKeyUp: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === ' ') spaceDown.current = false;
    },
    onBlur: () => {
      spaceDown.current = false;
    },
  };
}

/** Two fingers move and zoom the canvas. `other` is the one that didn't move just now. */
function pinch(editor: OpenDrawing['editor'], other: Point, before: Point, after: Point): void {
  const distance = (point: Point) => Math.hypot(point.x - other.x, point.y - other.y);
  const middle = { x: (after.x + other.x) / 2, y: (after.y + other.y) / 2 };
  editor.panBy({ x: (after.x - before.x) / 2, y: (after.y - before.y) / 2 });
  editor.zoomBy(Math.max(1, distance(after)) / Math.max(1, distance(before)), middle);
}
