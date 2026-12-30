import { FONT_SIZES, LINE_HEIGHT, type DrawingElement } from '@folio/document';
import { useLayoutEffect, useRef } from 'react';
import { TextArea } from '../design/TextArea';
import type { Camera } from './camera';
import styles from './Canvas.module.css';
import type { DrawingEditor } from './drawing-editor';
import { measureText } from './measure-text';

interface TextFieldProps {
  editor: DrawingEditor;
  element: DrawingElement;
  camera: Camera;
  /** Goes back to the canvas, so its keys work again. */
  onDone: () => void;
}

/** Lies exactly over the text it changes. */
export function TextField({ editor, element, camera, onDone }: TextFieldProps) {
  const field = useRef<HTMLTextAreaElement>(null);
  const { box, text, style, type } = element;
  const fontSize = FONT_SIZES[style.size];
  const room = measureText(text, fontSize);
  const isLabel = type === 'rect';
  const w = isLabel ? Math.max(box.w, room.w + fontSize) : room.w + fontSize;
  const x = isLabel ? box.x + (box.w - w) / 2 : box.x;
  const y = isLabel ? box.y + (box.h - room.h) / 2 : box.y;

  useLayoutEffect(() => {
    const element = field.current;
    element?.focus({ preventScroll: true });
    element?.setSelectionRange(element.value.length, element.value.length);
  }, []);

  return (
    <TextArea
      ref={field}
      className={styles.field}
      aria-label={isLabel ? 'Text in the rectangle' : 'Text in the drawing'}
      data-color={style.color}
      data-label={isLabel}
      start={text}
      wrap="off"
      rows={1}
      style={{
        translate: `${(x - camera.x) * camera.zoom}px ${(y - camera.y) * camera.zoom}px`,
        scale: camera.zoom,
        width: w,
        height: room.h,
        fontSize,
        lineHeight: LINE_HEIGHT,
      }}
      onChange={(event) => editor.write(event.currentTarget.value)}
      onBlur={() => editor.stopWriting()}
      onKeyDown={(event) => {
        event.stopPropagation();
        const isDone = event.key === 'Enter' && (event.ctrlKey || event.metaKey);
        if ((event.key !== 'Escape' && !isDone) || event.nativeEvent.isComposing) return;
        event.preventDefault();
        editor.stopWriting();
        onDone();
      }}
    />
  );
}
