import type { DrawingElement, ElementType } from './element';

const NAMES: Record<ElementType, readonly [one: string, many: string]> = {
  rect: ['rectangle', 'rectangles'],
  arrow: ['arrow', 'arrows'],
  path: ['line', 'lines'],
  text: ['text', 'texts'],
};

/** For people who can't see it: "Drawing with 2 rectangles and 1 arrow. It says: Old, New." */
export function describeDrawing(elements: readonly DrawingElement[]): string {
  if (elements.length === 0) return 'Empty drawing';
  const parts = Object.entries(NAMES).flatMap(([type, [one, many]]) => {
    const count = elements.filter((element) => element.type === type).length;
    return count > 0 ? [`${count} ${count === 1 ? one : many}`] : [];
  });
  const last = parts.pop() ?? '';
  const list = parts.length > 0 ? `${parts.join(', ')} and ${last}` : last;
  const words = drawingWords(elements);
  return `Drawing with ${list}.${words ? ` It says: ${words}.` : ''}`;
}

/** "Rectangle: Old host" */
export function describeElement({ type, text }: DrawingElement): string {
  const [name] = NAMES[type];
  const start = name.charAt(0).toUpperCase() + name.slice(1);
  return text ? `${start}: ${text.replace(/\s+/g, ' ')}` : start;
}

/** Everything written in a drawing, from back to front. */
export function drawingWords(elements: readonly DrawingElement[]): string {
  return elements
    .map(({ text }) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ');
}
