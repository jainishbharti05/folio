import { z } from 'zod';
import { TEXT_COLORS } from '../content/colors';

export const ELEMENT_TYPES = ['rect', 'arrow', 'path', 'text'] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

/** Names, so each theme can use its own shade. `ink` is the colour of text. */
export const DRAWING_COLORS = ['ink', ...TEXT_COLORS] as const;
export type DrawingColor = (typeof DRAWING_COLORS)[number];

/** How thick lines are and how large text is. */
export const DRAWING_SIZES = ['small', 'medium', 'large'] as const;
export type DrawingSize = (typeof DRAWING_SIZES)[number];

export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  w: number;
  h: number;
}

export interface ElementStyle {
  color: DrawingColor;
  size: DrawingSize;
}

/**
 * Each field is stored and replaced as a whole. So one person can move an element while another
 * gives it a new colour, and x and y never come from two people.
 */
export interface ElementFields {
  type: ElementType;
  box: Box;
  /**
   * For arrows (start and end) and freehand lines: x and y in turn, as parts of the box from 0
   * to 1. Moving or resizing changes only the box.
   */
  points: readonly number[];
  style: ElementStyle;
  /** The text itself, or the label in a rectangle. */
  text: string;
  /** Fractional index. Higher is in front. */
  z: string;
}

export interface DrawingElement extends ElementFields {
  id: string;
}

export const DEFAULT_STYLE: ElementStyle = { color: 'ink', size: 'medium' };

/** Far more than a screen, and small enough for SVG. */
const coordinate = z.number().min(-1e6).max(1e6);
const length = z.number().min(0).max(1e6);

/** Missing or damaged looks fall back to defaults. Without a type and a box there is nothing. */
const fieldsSchema: z.ZodType<ElementFields> = z.object({
  type: z.enum(ELEMENT_TYPES),
  box: z.object({ x: coordinate, y: coordinate, w: length, h: length }),
  points: z.array(z.number()).max(20_000).catch([]),
  style: z
    .object({
      color: z.enum(DRAWING_COLORS).catch(DEFAULT_STYLE.color),
      size: z.enum(DRAWING_SIZES).catch(DEFAULT_STYLE.size),
    })
    .catch(DEFAULT_STYLE),
  text: z.string().catch(''),
  z: z.string().catch(''),
});

/** Null for something that isn't an element, such as what is left of a deleted one. */
export function parseElement(id: string, fields: unknown): DrawingElement | null {
  const parsed = fieldsSchema.safeParse(fields);
  return parsed.success ? { id, ...parsed.data } : null;
}

/** From back to front. Two people can choose the same place while offline. The id then decides. */
export function byStacking(a: DrawingElement, b: DrawingElement): number {
  if (a.z !== b.z) return a.z < b.z ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}
