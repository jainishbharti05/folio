import type { Box, DrawingElement, DrawingSize, Point } from './element';

/**
 * What to draw for an element, for any program that can write SVG. The canvas and published
 * posts use the same shapes, so they always look the same.
 */
export type Shape =
  | { type: 'line'; d: string; width: number; filled: boolean }
  | { type: 'text'; lines: readonly TextLine[]; fontSize: number; centered: boolean };

export interface TextLine extends Point {
  text: string;
}

export const LINE_WIDTHS: Record<DrawingSize, number> = { small: 1.6, medium: 2.6, large: 5 };
export const FONT_SIZES: Record<DrawingSize, number> = { small: 15, medium: 20, large: 32 };
export const LINE_HEIGHT = 1.3;
/** From the middle of a line of text to where its letters stand, as a part of the font size. */
const BASELINE = 0.34;
const CORNER = 9;
const ARROW_HEAD = { angle: Math.PI / 6.5, length: 9, perWidth: 2.4 };

export function drawElement(element: DrawingElement): Shape[] {
  const { type, box, style, text } = element;
  const width = LINE_WIDTHS[style.size];
  switch (type) {
    case 'rect': {
      const outline: Shape = { type: 'line', d: roundedRect(box), width, filled: true };
      return text ? [outline, label(element)] : [outline];
    }
    case 'arrow':
      return [{ type: 'line', d: arrow(pointsOnCanvas(element), width), width, filled: false }];
    case 'path':
      return [{ type: 'line', d: smoothLine(pointsOnCanvas(element)), width, filled: false }];
    case 'text':
      return [label(element)];
  }
}

/** The points of an arrow or a freehand line, where they are on the canvas. */
export function pointsOnCanvas({ box, points }: Pick<DrawingElement, 'box' | 'points'>): Point[] {
  const found: Point[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) {
    found.push({
      x: box.x + (points[i] ?? 0) * box.w,
      y: box.y + (points[i + 1] ?? 0) * box.h,
    });
  }
  return found;
}

function label({ type, box, style, text }: DrawingElement): Shape {
  const centered = type === 'rect';
  const fontSize = FONT_SIZES[style.size];
  const step = fontSize * LINE_HEIGHT;
  const lines = text.split('\n');
  const top = centered ? box.y + (box.h - lines.length * step) / 2 : box.y;
  return {
    type: 'text',
    centered,
    fontSize,
    lines: lines.map((line, index) => ({
      text: line,
      x: round(centered ? box.x + box.w / 2 : box.x),
      y: round(top + (index + 0.5) * step + BASELINE * fontSize),
    })),
  };
}

function roundedRect({ x, y, w, h }: Box): string {
  const r = Math.min(CORNER, w / 2, h / 2);
  const corner = (dx: number, dy: number) => `a${n(r)} ${n(r)} 0 0 1 ${n(dx)} ${n(dy)}`;
  return (
    `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${corner(r, r)}v${n(h - 2 * r)}${corner(-r, r)}` +
    `h${n(2 * r - w)}${corner(-r, -r)}v${n(2 * r - h)}${corner(r, -r)}z`
  );
}

function arrow(points: readonly Point[], width: number): string {
  const [from, to] = [points[0], points.at(-1)];
  if (!from || !to) return '';
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const length = Math.min(ARROW_HEAD.length + ARROW_HEAD.perWidth * width, distance / 2);
  const direction = Math.atan2(to.y - from.y, to.x - from.x);
  const side = (angle: number): Point => ({
    x: to.x - length * Math.cos(direction + angle),
    y: to.y - length * Math.sin(direction + angle),
  });
  const [left, right] = [side(ARROW_HEAD.angle), side(-ARROW_HEAD.angle)];
  return `M${at(from)}L${at(to)}M${at(left)}L${at(to)}L${at(right)}`;
}

/** Curves through the middle between each two points, which rounds off every corner. */
function smoothLine(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first) return '';
  let d = `M${at(first)}`;
  for (const [index, point] of rest.entries()) {
    const next = rest[index + 1];
    d += next
      ? `Q${at(point)} ${at({ x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 })}`
      : `L${at(point)}`;
  }
  // A dot is a line without a length. Browsers draw its round ends.
  return rest.length === 0 ? `${d}h0` : d;
}

function at({ x, y }: Point): string {
  return `${n(x)} ${n(y)}`;
}

function n(value: number): string {
  return String(round(value));
}

function round(value: number): number {
  return Math.round(value * 10) / 10 || 0;
}
