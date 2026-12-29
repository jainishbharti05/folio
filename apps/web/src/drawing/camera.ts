import type { Box, Point } from '@folio/document';

/** Which part of the canvas is on the screen: the point in the top left corner, and the zoom. */
export interface Camera extends Point {
  zoom: number;
}

export interface Size {
  w: number;
  h: number;
}

export const START: Camera = { x: 0, y: 0, zoom: 1 };
const [SMALLEST, LARGEST] = [0.1, 4];
/** Room around the drawing when all of it is shown. */
const MARGIN = 32;

export function toCanvas(camera: Camera, { x, y }: Point): Point {
  return { x: camera.x + x / camera.zoom, y: camera.y + y / camera.zoom };
}

export function toScreen(camera: Camera, { x, y }: Point): Point {
  return { x: (x - camera.x) * camera.zoom, y: (y - camera.y) * camera.zoom };
}

/** Moves the canvas by a distance on the screen. */
export function pan(camera: Camera, { x, y }: Point): Camera {
  return { ...camera, x: camera.x - x / camera.zoom, y: camera.y - y / camera.zoom };
}

/** What is under `at`, a point on the screen, stays there. */
export function zoomTo(camera: Camera, wanted: number, at: Point): Camera {
  const zoom = Math.min(LARGEST, Math.max(SMALLEST, wanted));
  const { x, y } = toCanvas(camera, at);
  return { x: x - at.x / zoom, y: y - at.y / zoom, zoom };
}

/** Shows the whole drawing in the middle, never larger than life. */
export function fit(bounds: Box | null, screen: Size): Camera {
  if (!bounds || screen.w === 0 || screen.h === 0) return START;
  const zoom = Math.max(
    SMALLEST,
    Math.min(
      1,
      (screen.w - 2 * MARGIN) / Math.max(1, bounds.w),
      (screen.h - 2 * MARGIN) / Math.max(1, bounds.h),
    ),
  );
  return {
    x: bounds.x + bounds.w / 2 - screen.w / 2 / zoom,
    y: bounds.y + bounds.h / 2 - screen.h / 2 / zoom,
    zoom,
  };
}
