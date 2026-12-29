import type { Box, DrawingElement, ElementStyle, Point } from '@folio/document';
import { pan, toCanvas } from './camera';
import type { EditorState } from './editor-state';
import {
  boundsOf,
  boxAround,
  elementAt,
  moveBox,
  overlaps,
  resizeBox,
  roundBox,
  scaleInside,
  simplify,
  toBoxAndPoints,
  type Corner,
} from './geometry';
import type { DrawingChange } from './stored-drawing';

/** From pressing down to letting go. Points are on the screen, from the canvas's corner. */
export interface Gesture {
  move: (to: Point, shift: boolean) => Partial<EditorState>;
  /** What to store, and what stays selected. */
  end: () => { change?: DrawingChange; state?: Partial<EditorState> };
}

export interface GestureStart {
  state: EditorState;
  elements: readonly DrawingElement[];
  from: Point;
  /** How far off a finger or mouse may be, on the screen. */
  reach: number;
}

/** For a new element. The gesture adds the shape. */
export interface NewElement {
  id: string;
  z: string;
  style: ElementStyle;
}

const CLICK_DISTANCE = 4;
const CLICKED_RECT = { w: 160, h: 80 };

export function panGesture({ state, from }: GestureStart): Gesture {
  return {
    move: (to) => ({ camera: pan(state.camera, { x: to.x - from.x, y: to.y - from.y }) }),
    end: () => ({}),
  };
}

export function rectGesture({ state, from }: GestureStart, start: NewElement): Gesture {
  const a = toCanvas(state.camera, from);
  const clicked = {
    ...CLICKED_RECT,
    x: a.x - CLICKED_RECT.w / 2,
    y: a.y - CLICKED_RECT.h / 2,
  };
  const make = (box: Box): DrawingElement => ({
    ...start,
    type: 'rect',
    box: roundBox(box),
    points: [],
    text: '',
  });
  let element = make(clicked);
  return {
    move: (to, shift) => {
      let b = toCanvas(state.camera, to);
      if (shift) {
        const side = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        b = { x: a.x + side * Math.sign(b.x - a.x), y: a.y + side * Math.sign(b.y - a.y) };
      }
      element = make(isClick(from, to) ? clicked : boxAround([a, b]));
      return { live: byId([element]) };
    },
    end: () => finish(element),
  };
}

export function arrowGesture({ state, from }: GestureStart, start: NewElement): Gesture {
  const a = toCanvas(state.camera, from);
  let element: DrawingElement | null = null;
  return {
    move: (to, shift) => {
      const b = toCanvas(state.camera, to);
      element = isClick(from, to)
        ? null
        : {
            ...start,
            type: 'arrow',
            text: '',
            ...toBoxAndPoints([a, shift ? straighten(a, b) : b]),
          };
      return { live: byId(element ? [element] : []) };
    },
    end: () => (element ? finish(element) : {}),
  };
}

export function penGesture({ state, from }: GestureStart, start: NewElement): Gesture {
  const { camera } = state;
  const drawn = [toCanvas(camera, from)];
  const make = (points: readonly Point[]): DrawingElement => ({
    ...start,
    type: 'path',
    text: '',
    ...toBoxAndPoints(points),
  });
  return {
    move: (to) => {
      drawn.push(toCanvas(camera, to));
      return { live: byId([make(drawn)]) };
    },
    // The hand is never that exact, so nobody sees the difference.
    end: () => ({ change: { add: [make(simplify(drawn, 0.6 / camera.zoom))] } }),
  };
}

export function eraseGesture({ state, elements, from, reach }: GestureStart): Gesture {
  const { camera } = state;
  const erasing = new Set<string>();
  let last = from;
  const touch = (at: Point) => {
    const hit = elementAt(
      elements.filter(({ id }) => !erasing.has(id)),
      toCanvas(camera, at),
      reach / camera.zoom,
    );
    if (hit) erasing.add(hit.id);
  };
  touch(from);
  return {
    move: (to) => {
      // A fast mouse skips over thin lines, so this looks along the way too.
      const steps = Math.ceil(Math.hypot(to.x - last.x, to.y - last.y) / Math.max(1, reach));
      for (let step = 1; step <= steps; step += 1) {
        const part = step / steps;
        touch({ x: last.x + (to.x - last.x) * part, y: last.y + (to.y - last.y) * part });
      }
      last = to;
      return { erasing: new Set(erasing) };
    },
    end: () => (erasing.size > 0 ? { change: { remove: erasing } } : {}),
  };
}

export function areaGesture({ state, elements, from }: GestureStart, shift: boolean): Gesture {
  const a = toCanvas(state.camera, from);
  const kept = shift ? state.selection : new Set<string>();
  return {
    move: (to) => {
      const area = boxAround([a, toCanvas(state.camera, to)]);
      const inside = elements.filter(({ box }) => overlaps(area, box)).map(({ id }) => id);
      return { area, selection: new Set([...kept, ...inside]) };
    },
    end: () => ({}),
  };
}

/** Moves the selected elements. */
export function dragGesture({ state, elements, from }: GestureStart): Gesture {
  const dragged = elements.filter(({ id }) => state.selection.has(id));
  let moved: DrawingElement[] = [];
  return {
    move: (to, shift) => {
      if (moved.length === 0 && isClick(from, to)) return {};
      let by = {
        x: (to.x - from.x) / state.camera.zoom,
        y: (to.y - from.y) / state.camera.zoom,
      };
      if (shift) by = Math.abs(by.x) > Math.abs(by.y) ? { ...by, y: 0 } : { ...by, x: 0 };
      moved = dragged.map((element) => ({
        ...element,
        box: roundBox(moveBox(element.box, by)),
      }));
      return { live: byId(moved) };
    },
    end: () => storeBoxes(moved),
  };
}

/** Resizes the selected elements together. Text keeps its size and only moves along. */
export function resizeGesture({ state, elements, from }: GestureStart, corner: Corner): Gesture {
  const resized = elements.filter(({ id }) => state.selection.has(id));
  const bounds = boundsOf(resized.map(({ box }) => box));
  let changed: DrawingElement[] = [];
  return {
    move: (to, shift) => {
      if (!bounds) return {};
      // The handle is a little outside the corner, which must not jump to the mouse.
      const moved = toCanvas(
        { ...state.camera, ...cornerOf(bounds, corner) },
        {
          x: to.x - from.x,
          y: to.y - from.y,
        },
      );
      const next = resizeBox(bounds, corner, moved, shift);
      changed = resized.map((element) => {
        const box = scaleInside(element.box, bounds, next);
        const { w, h } = element.type === 'text' ? element.box : box;
        return { ...element, box: roundBox({ ...box, w, h }) };
      });
      return { live: byId(changed) };
    },
    end: () => storeBoxes(changed),
  };
}

/** Moves one end of an arrow. */
export function arrowEndGesture(
  { state }: GestureStart,
  arrow: DrawingElement,
  other: Point,
  end: 'start' | 'end',
): Gesture {
  let changed: DrawingElement | null = null;
  return {
    move: (to, shift) => {
      const point = toCanvas(state.camera, to);
      const moved = shift ? straighten(other, point) : point;
      changed = {
        ...arrow,
        ...toBoxAndPoints(end === 'start' ? [moved, other] : [other, moved]),
      };
      return { live: byId([changed]) };
    },
    end: () => {
      if (!changed) return {};
      const { box, points } = changed;
      return { change: { change: new Map([[arrow.id, { box, points }]]) } };
    },
  };
}

function cornerOf({ x, y, w, h }: Box, corner: Corner): Point {
  return { x: corner.endsWith('w') ? x : x + w, y: corner.startsWith('n') ? y : y + h };
}

function finish(element: DrawingElement): ReturnType<Gesture['end']> {
  return {
    change: { add: [element] },
    state: { tool: 'select', selection: new Set([element.id]) },
  };
}

function storeBoxes(elements: readonly DrawingElement[]): ReturnType<Gesture['end']> {
  if (elements.length === 0) return {};
  return { change: { change: new Map(elements.map(({ id, box }) => [id, { box }])) } };
}

function byId(elements: readonly DrawingElement[]): Map<string, DrawingElement> {
  return new Map(elements.map((element) => [element.id, element]));
}

function isClick(from: Point, to: Point): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) < CLICK_DISTANCE;
}

/** The nearest direction that is a multiple of 45 degrees. */
function straighten(from: Point, to: Point): Point {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const step = Math.PI / 4;
  const straight = Math.round(angle / step) * step;
  const length = Math.hypot(to.x - from.x, to.y - from.y) * Math.cos(angle - straight);
  return { x: from.x + length * Math.cos(straight), y: from.y + length * Math.sin(straight) };
}
