import { pointsOnCanvas, type Box, type DrawingElement, type Point } from '@folio/document';
import { toScreen, type Camera } from './camera';
import { boundsOf, CORNERS, type Corner } from './geometry';

export type HandleId = Corner | 'start' | 'end';

export interface Handle {
  id: HandleId;
  /** On the screen. */
  at: Point;
}

/** The dots for resizing what is selected. Text gets its size from the style, so it has none. */
export function handlesOf(selected: readonly DrawingElement[], camera: Camera): Handle[] {
  const [first] = selected;
  if (!first || selected.every(({ type }) => type === 'text')) return [];
  if (selected.length === 1 && first.type === 'arrow') {
    const points = pointsOnCanvas(first);
    const [start, end] = [points[0], points.at(-1)];
    if (!start || !end) return [];
    return [
      { id: 'start', at: toScreen(camera, start) },
      { id: 'end', at: toScreen(camera, end) },
    ];
  }
  const bounds = boundsOf(selected.map(({ box }) => box));
  if (!bounds) return [];
  const frame = frameOf(bounds, camera);
  return CORNERS.map((id) => ({
    id,
    at: {
      x: id.endsWith('w') ? frame.x : frame.x + frame.w,
      y: id.startsWith('n') ? frame.y : frame.y + frame.h,
    },
  }));
}

const GAP = 5;

/** The line around something selected, on the screen, with a little room. */
export function frameOf(box: Box, camera: Camera): Box {
  const { x, y } = toScreen(camera, box);
  return {
    x: x - GAP,
    y: y - GAP,
    w: box.w * camera.zoom + 2 * GAP,
    h: box.h * camera.zoom + 2 * GAP,
  };
}

export function isCorner(id: HandleId): id is Corner {
  return id !== 'start' && id !== 'end';
}
