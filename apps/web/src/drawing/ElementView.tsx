import { drawElement, type DrawingElement } from '@folio/document';
import '@folio/document/styles/drawing.css';
import { memo } from 'react';
import styles from './Canvas.module.css';

interface ElementViewProps {
  element: DrawingElement;
  /** Under the eraser. */
  isLeaving: boolean;
  /** The text is in a text field right now. */
  isWriting: boolean;
}

/** Draws again only when the element itself changes, so large drawings stay quick. */
export const ElementView = memo(function ElementView({
  element,
  isLeaving,
  isWriting,
}: ElementViewProps) {
  return (
    <g className={styles.element} data-color={element.style.color} data-leaving={isLeaving}>
      {drawElement(element).map((shape, index) => {
        if (shape.type === 'line') {
          return (
            <path
              key={index}
              d={shape.d}
              strokeWidth={shape.width}
              className={shape.filled ? 'drawing-filled' : 'drawing-line'}
            />
          );
        }
        if (isWriting) return null;
        return (
          <text
            key={index}
            className="drawing-text"
            fontSize={shape.fontSize}
            textAnchor={shape.centered ? 'middle' : 'start'}
          >
            {shape.lines.map(({ text, x, y }, line) => (
              <tspan key={line} x={x} y={y}>
                {text}
              </tspan>
            ))}
          </text>
        );
      })}
    </g>
  );
});
