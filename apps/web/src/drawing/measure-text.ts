import { LINE_HEIGHT } from '@folio/document';
import type { Size } from './camera';

let context: CanvasRenderingContext2D | null = null;

/** The room a text takes, in the font of the app. */
export function measureText(text: string, fontSize: number): Size {
  context ??= document.createElement('canvas').getContext('2d');
  const lines = text.split('\n');
  const height = Math.ceil(lines.length * fontSize * LINE_HEIGHT);
  if (!context) return { w: fontSize, h: height };
  // The same as .drawing-text in drawing.css.
  context.font = `500 ${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
  const widths = lines.map((line) => context?.measureText(line).width ?? 0);
  return { w: Math.ceil(Math.max(fontSize / 2, ...widths)), h: height };
}
