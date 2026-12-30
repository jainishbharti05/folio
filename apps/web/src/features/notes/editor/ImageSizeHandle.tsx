import { SMALLEST_IMAGE } from '@folio/document/content';
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

const STEP = 5;
const KEYS: Partial<Record<string, (size: number) => number>> = {
  ArrowRight: (size) => size + STEP,
  ArrowUp: (size) => size + STEP,
  ArrowLeft: (size) => size - STEP,
  ArrowDown: (size) => size - STEP,
  Home: () => SMALLEST_IMAGE,
  End: () => 100,
};

interface ImageSizeHandleProps {
  /** In percent of the largest width. */
  size: number;
  /** While it is dragged. */
  onDrag: (size: number) => void;
  onChange: (size: number) => void;
}

/** The right edge of an image. Drag it, or use the arrow keys. */
export function ImageSizeHandle({ size, onDrag, onChange }: ImageSizeHandleProps) {
  const start = useRef<{ x: number; size: number; fullWidth: number } | null>(null);

  const sizeAt = (event: PointerEvent): number => {
    if (!start.current) return size;
    const { x, size: before, fullWidth } = start.current;
    return withinLimits(before + ((event.clientX - x) / fullWidth) * 100);
  };
  const grab = (event: PointerEvent<HTMLDivElement>) => {
    const width = event.currentTarget.parentElement?.clientWidth ?? 0;
    if (event.button !== 0 || width === 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    start.current = { x: event.clientX, size, fullWidth: (width / size) * 100 };
  };
  const letGo = (event: PointerEvent) => {
    if (!start.current) return;
    onChange(sizeAt(event));
    start.current = null;
  };
  const press = (event: KeyboardEvent) => {
    const change = KEYS[event.key];
    if (!change) return;
    event.preventDefault();
    onChange(withinLimits(change(size)));
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      className="image-size"
      aria-label="Image size"
      aria-valuemin={SMALLEST_IMAGE}
      aria-valuemax={100}
      aria-valuenow={size}
      aria-valuetext={`${size}%`}
      onPointerDown={grab}
      onPointerMove={(event) => start.current && onDrag(sizeAt(event))}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onKeyDown={press}
    />
  );
}

function withinLimits(size: number): number {
  return Math.min(100, Math.max(SMALLEST_IMAGE, Math.round(size)));
}
