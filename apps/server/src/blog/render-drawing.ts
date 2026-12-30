import {
  describeDrawing,
  drawElement,
  type Box,
  type DrawingElement,
  type Shape,
} from '@folio/document';
import { html, text, type Html } from './html';

const MARGIN = 16;

/** Null if there is nothing in it. */
export function renderDrawing(elements: readonly DrawingElement[]): Html | null {
  if (elements.length === 0) return null;
  const { x, y, w, h } = areaOf(elements);
  return html(
    'figure',
    { class: 'post-drawing' },
    html(
      'svg',
      {
        viewBox: [x, y, w, h].join(' '),
        width: w,
        height: h,
        role: 'img',
        'aria-label': describeDrawing(elements),
      },
      ...elements.map((element) =>
        html('g', { 'data-color': element.style.color }, ...drawElement(element).map(renderShape)),
      ),
    ),
  );
}

function renderShape(shape: Shape): Html {
  if (shape.type === 'line') {
    return html('path', {
      d: shape.d,
      'stroke-width': shape.width,
      class: shape.filled ? 'drawing-filled' : 'drawing-line',
    });
  }
  return html(
    'text',
    {
      class: 'drawing-text',
      'font-size': shape.fontSize,
      'text-anchor': shape.centered ? 'middle' : 'start',
    },
    ...shape.lines.map((line) => html('tspan', { x: line.x, y: line.y }, text(line.text))),
  );
}

function areaOf(elements: readonly DrawingElement[]): Box {
  const boxes = elements.map(({ box }) => box);
  const x = Math.floor(Math.min(...boxes.map((box) => box.x)) - MARGIN);
  const y = Math.floor(Math.min(...boxes.map((box) => box.y)) - MARGIN);
  return {
    x,
    y,
    w: Math.ceil(Math.max(...boxes.map((box) => box.x + box.w)) + MARGIN) - x,
    h: Math.ceil(Math.max(...boxes.map((box) => box.y + box.h)) + MARGIN) - y,
  };
}
