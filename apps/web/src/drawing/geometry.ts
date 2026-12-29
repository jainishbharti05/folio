import { pointsOnCanvas, type Box, type DrawingElement, type Point } from '@folio/document';

export function boxAround(points: readonly Point[]): Box {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The smallest box around all of them. Null if there are none. */
export function boundsOf(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  return boxAround(
    boxes.flatMap(({ x, y, w, h }) => [
      { x, y },
      { x: x + w, y: y + h },
    ]),
  );
}

export function moveBox(box: Box, { x, y }: Point): Box {
  return { ...box, x: box.x + x, y: box.y + y };
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

/** Points where they are on the canvas, as the box and points of an element. */
export function toBoxAndPoints(points: readonly Point[]): { box: Box; points: number[] } {
  const bounds = boxAround(points);
  const box = { x: tenth(bounds.x), y: tenth(bounds.y), w: tenth(bounds.w), h: tenth(bounds.h) };
  const part = (offset: number, length: number) =>
    length === 0 ? 0 : Math.round(Math.min(1, Math.max(0, offset / length)) * 1e4) / 1e4;
  return {
    box,
    points: points.flatMap(({ x, y }) => [part(x - box.x, box.w), part(y - box.y, box.h)]),
  };
}

export function roundBox({ x, y, w, h }: Box): Box {
  return { x: tenth(x), y: tenth(y), w: tenth(w), h: tenth(h) };
}

function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The element in front at this point. `elements` go from back to front. */
export function elementAt(
  elements: readonly DrawingElement[],
  point: Point,
  tolerance: number,
): DrawingElement | undefined {
  return elements.findLast((element) => isAt(element, point, tolerance));
}

function isAt(element: DrawingElement, point: Point, tolerance: number): boolean {
  const { x, y, w, h } = element.box;
  const near = { x: x - tolerance, y: y - tolerance, w: w + 2 * tolerance, h: h + 2 * tolerance };
  if (!overlaps(near, { ...point, w: 0, h: 0 })) return false;
  if (element.type === 'rect' || element.type === 'text') return true;
  const points = pointsOnCanvas(element);
  return points.some((end, index) => {
    const start = points[Math.max(0, index - 1)] ?? end;
    return distanceToLine(point, start, end) <= tolerance;
  });
}

function distanceToLine(point: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const lengthSquared = dx * dx + dy * dy;
  const along =
    lengthSquared === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
  const t = Math.min(1, Math.max(0, along));
  return Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy);
}

/** Leaves out points that change the line by less than `tolerance` (Ramer, Douglas, Peucker). */
export function simplify(points: readonly Point[], tolerance: number): Point[] {
  const keep = new Set([0, points.length - 1]);
  const parts: [number, number][] = [[0, points.length - 1]];
  for (let part = parts.pop(); part; part = parts.pop()) {
    const [start, end] = part;
    const [a, b] = [points[start], points[end]];
    if (!a || !b) continue;
    let [farthest, index] = [tolerance, -1];
    for (let i = start + 1; i < end; i += 1) {
      const distance = distanceToLine(points[i] ?? a, a, b);
      if (distance > farthest) [farthest, index] = [distance, i];
    }
    if (index < 0) continue;
    keep.add(index);
    parts.push([start, index], [index, end]);
  }
  return points.filter((_point, index) => keep.has(index));
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';
export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se'];

const SMALLEST = 8;

/** The box after dragging one corner to a point. The opposite corner stays where it is. */
export function resizeBox(box: Box, corner: Corner, to: Point, keepShape: boolean): Box {
  const [left, top] = [corner.endsWith('w'), corner.startsWith('n')];
  const fixed = { x: left ? box.x + box.w : box.x, y: top ? box.y + box.h : box.y };
  // What has no width, such as a line straight down, keeps it that way.
  let w = box.w && Math.max(SMALLEST, left ? fixed.x - to.x : to.x - fixed.x);
  let h = box.h && Math.max(SMALLEST, top ? fixed.y - to.y : to.y - fixed.y);
  if (keepShape && box.w > 0 && box.h > 0) {
    const scale = Math.max(w / box.w, h / box.h);
    [w, h] = [box.w * scale, box.h * scale];
  }
  return { x: left ? fixed.x - w : fixed.x, y: top ? fixed.y - h : fixed.y, w, h };
}

/** Where a box ends up when the bounds around it change. */
export function scaleInside(box: Box, from: Box, to: Box): Box {
  const [sx, sy] = [from.w ? to.w / from.w : 1, from.h ? to.h / from.h : 1];
  return {
    x: to.x + (box.x - from.x) * sx,
    y: to.y + (box.y - from.y) * sy,
    w: box.w * sx,
    h: box.h * sy,
  };
}
