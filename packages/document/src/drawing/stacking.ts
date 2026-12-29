import { generateNKeysBetween } from 'fractional-indexing';
import type { DrawingElement } from './element';

/** Places in front of all of these, for `count` elements. `elements` go from back to front. */
export function placesInFront(elements: readonly DrawingElement[], count: number): string[] {
  return places(elements.at(-1)?.z ?? null, null, count);
}

export function placesBehind(elements: readonly DrawingElement[], count: number): string[] {
  return places(null, elements[0]?.z ?? null, count);
}

/** A damaged place from someone else must not stop anyone from drawing. */
function places(before: string | null, after: string | null, count: number): string[] {
  try {
    return generateNKeysBetween(before, after, count);
  } catch {
    return generateNKeysBetween(null, null, count);
  }
}
