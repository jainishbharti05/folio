import {
  FONT_SIZES,
  placesBehind,
  placesInFront,
  pointsOnCanvas,
  type Box,
  type DrawingElement,
  type ElementFields,
  type ElementStyle,
  type Point,
} from '@folio/document';
import { fit, pan, toCanvas, zoomTo, type Camera, type Size } from './camera';
import { AT_REST, FIRST_STATE, NOTHING, type EditorState } from './editor-state';
import { boundsOf, elementAt, moveBox } from './geometry';
import {
  areaGesture,
  arrowEndGesture,
  arrowGesture,
  dragGesture,
  eraseGesture,
  panGesture,
  penGesture,
  rectGesture,
  resizeGesture,
  type Gesture,
  type GestureStart,
  type NewElement,
} from './gestures';
import { handlesOf, isCorner, type HandleId } from './handles';
import type { StoredDrawing } from './stored-drawing';
import type { ToolId } from './tools';

export interface DrawingEditorTools {
  newId: () => string;
  /** How much room a text takes. Needs the font, so it comes from the browser. */
  measure: (text: string, fontSize: number) => Size;
  /** Looking around still works. Everything that would change the drawing does nothing. */
  isReadOnly?: boolean;
}

export interface Press {
  shift: boolean;
  /** A finger, which is less exact than a mouse, and which moves the canvas where it is empty. */
  touch: boolean;
  /** The middle button, or the space bar held down. */
  pan: boolean;
}

const COPY_OFFSET = 16;
const ZOOM_STEP = 1.25;

/**
 * Everything a person can do in one drawing, without React and without the page. The view shows
 * its state and passes on what the mouse and the keyboard do.
 */
export class DrawingEditor {
  readonly drawing: StoredDrawing;
  readonly isReadOnly: boolean;
  readonly #tools: DrawingEditorTools;
  readonly #listeners = new Set<() => void>();
  readonly #stopListening: () => void;
  #state = FIRST_STATE;
  #screen: Size = { w: 0, h: 0 };
  #gesture: Gesture | null = null;
  /** A text that isn't stored yet, because nothing has been written. */
  #newText: DrawingElement | null = null;
  /** The next change belongs to the same step, for as long as this is the same. */
  #lastStep = '';

  constructor(drawing: StoredDrawing, tools: DrawingEditorTools) {
    this.drawing = drawing;
    this.#tools = tools;
    this.isReadOnly = tools.isReadOnly ?? false;
    if (this.isReadOnly) this.#state = { ...FIRST_STATE, tool: 'hand' };
    this.#stopListening = drawing.subscribe(() => this.#afterChange());
  }

  readonly getState = (): EditorState => this.#state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  close(): void {
    this.stopWriting();
    this.#stopListening();
    this.#listeners.clear();
    this.drawing.close();
  }

  // Tools and looks

  pickTool(tool: ToolId): void {
    if (this.isReadOnly) return;
    this.stopWriting();
    this.cancel();
    this.#set({ tool, selection: tool === 'select' ? this.#state.selection : NOTHING });
  }

  /** For the selected elements, and for what is drawn next. */
  changeStyle(change: Partial<ElementStyle>): void {
    this.#set({ style: { ...this.#state.style, ...change } });
    const fields = this.selected().map((element) => {
      const style = { ...element.style, ...change };
      return [element.id, { style, ...this.#textBox({ ...element, style }) }] as const;
    });
    if (fields.length > 0) this.#store({ change: new Map(fields) });
  }

  /** What the look buttons show: the look of the first selected element, or the next one's. */
  currentStyle(): ElementStyle {
    return this.selected()[0]?.style ?? this.#state.style;
  }

  // Mouse, pen and fingers. Points are on the screen, from the canvas's corner.

  press(from: Point, { shift, touch, pan: isPan }: Press): void {
    const wasWriting = this.#state.writing !== null;
    this.stopWriting();
    const reach = touch ? 16 : 6;
    const start: GestureStart = {
      state: this.#state,
      elements: this.drawing.getElements(),
      from,
      reach,
    };
    this.#gesture =
      isPan || this.isReadOnly
        ? panGesture(start)
        : this.#startGesture(start, shift, touch, wasWriting);
    if (this.#state.tool === 'erase') this.moveTo(from, shift);
  }

  moveTo(to: Point, shift: boolean): void {
    if (this.#gesture) this.#set(this.#gesture.move(to, shift));
  }

  release(at: Point): void {
    if (!this.#gesture) return;
    if (this.#state.tool === 'text') {
      this.#gesture = null;
      this.writeAt(at);
      return;
    }
    const { change, state } = this.#gesture.end();
    this.#gesture = null;
    if (change) this.#store(change);
    this.#set({ ...AT_REST, ...state });
  }

  /** Forgets the gesture, as if it had never started. */
  cancel(): void {
    this.#gesture = null;
    this.#set(AT_REST);
  }

  isBusy(): boolean {
    return this.#gesture !== null;
  }

  /** Writes in the element at this point, or starts a new text there. */
  writeAt(at: Point): void {
    if (this.isReadOnly) return;
    const point = toCanvas(this.#state.camera, at);
    const hit = elementAt(this.drawing.getElements(), point, 0);
    if (hit && canHoldText(hit)) this.startWriting(hit.id);
    else this.#startText(point);
  }

  /** Puts what the tool makes in the middle, for people who don't use a mouse. */
  placeInMiddle(): void {
    const { x, y } = this.#middle();
    const half = this.#state.tool === 'arrow' ? 60 : 0;
    this.press({ x: x - half, y }, { shift: false, touch: false, pan: false });
    this.moveTo({ x: x + half, y }, false);
    this.release({ x, y });
  }

  // Text

  startWriting(elementId: string): void {
    const element = this.drawing.get(elementId);
    if (this.isReadOnly || !element || !canHoldText(element)) return;
    this.#lastStep = '';
    this.#set({ tool: 'select', writing: elementId, selection: new Set([elementId]) });
  }

  /** Every letter is stored at once, like in a note. One undo takes back all of them. */
  write(text: string): void {
    const { writing } = this.#state;
    if (writing === null) return;
    const step = `write ${writing}`;
    const stored = this.drawing.get(writing);
    if (stored) {
      const change = { text, ...this.#textBox({ ...stored, text }) };
      this.#store({ change: new Map([[writing, change]]) }, step);
    } else if (this.#newText) {
      const element = { ...this.#newText, text };
      this.#newText = null;
      this.#store({ add: [{ ...element, ...this.#textBox(element) }] }, step);
      this.#set(AT_REST);
    }
  }

  stopWriting(): void {
    const { writing } = this.#state;
    if (writing === null) return;
    const element = this.drawing.get(writing);
    this.#newText = null;
    const isBlank = element?.type === 'text' && element.text.trim() === '';
    if (isBlank) this.#store({ remove: [writing] }, `write ${writing}`);
    this.#lastStep = '';
    this.#set({ ...AT_REST, writing: null });
  }

  // The selection

  selected(): DrawingElement[] {
    const { selection } = this.#state;
    return this.drawing.getElements().filter(({ id }) => selection.has(id));
  }

  select(ids: Iterable<string>): void {
    this.stopWriting();
    const tool = this.isReadOnly ? 'hand' : 'select';
    this.#set({ tool, selection: new Set(ids) });
  }

  selectAll(): void {
    this.select(this.drawing.getElements().map(({ id }) => id));
  }

  /** The next element in front of the selected one, or behind it. False at the end. */
  selectNext(direction: 1 | -1): boolean {
    const elements = this.drawing.getElements();
    const { selection } = this.#state;
    const current = elements.findIndex(({ id }) => selection.has(id));
    let next = current + direction;
    if (current < 0) next = direction === 1 ? 0 : elements.length - 1;
    const element = elements[next];
    if (!element) return false;
    this.select([element.id]);
    this.#showOnScreen(element.box);
    return true;
  }

  /** Moves the selected elements by a distance on the canvas. */
  nudge(by: Point): void {
    const moved = this.selected().map(({ id, box }) => [id, { box: moveBox(box, by) }] as const);
    if (moved.length === 0) return;
    this.#store({ change: new Map(moved) }, `nudge ${[...this.#state.selection].join()}`);
  }

  remove(): void {
    const { selection } = this.#state;
    if (selection.size > 0) this.#store({ remove: selection });
  }

  duplicate(): void {
    const originals = this.selected();
    if (this.isReadOnly || originals.length === 0) return;
    const places = placesInFront(this.drawing.getElements(), originals.length);
    const copies = originals.map((element, index) => ({
      ...element,
      id: this.#tools.newId(),
      box: moveBox(element.box, { x: COPY_OFFSET, y: COPY_OFFSET }),
      z: places[index] ?? element.z,
    }));
    this.#store({ add: copies });
    this.#set({ selection: new Set(copies.map(({ id }) => id)) });
  }

  bringToFront(): void {
    this.#restack(placesInFront);
  }

  sendToBack(): void {
    this.#restack(placesBehind);
  }

  undo(): void {
    this.stopWriting();
    this.#lastStep = '';
    this.drawing.undo();
  }

  redo(): void {
    this.stopWriting();
    this.#lastStep = '';
    this.drawing.redo();
  }

  // What is on the screen

  setScreen(screen: Size): void {
    const isFirst = this.#screen.w === 0;
    this.#screen = screen;
    if (isFirst) this.showAll();
  }

  showAll(): void {
    const bounds = boundsOf(this.drawing.getElements().map(({ box }) => box));
    this.#set({ camera: fit(bounds, this.#screen) });
  }

  panBy(distance: Point): void {
    this.#set({ camera: pan(this.#state.camera, distance) });
  }

  /** `at` stays where it is. Without it, the middle does. */
  zoomBy(factor: number, at: Point = this.#middle()): void {
    this.#set({ camera: zoomTo(this.#state.camera, this.#state.camera.zoom * factor, at) });
  }

  zoomIn(): void {
    this.zoomBy(ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoomBy(1 / ZOOM_STEP);
  }

  resetZoom(): void {
    this.#set({ camera: zoomTo(this.#state.camera, 1, this.#middle()) });
  }

  #middle(): Point {
    return { x: this.#screen.w / 2, y: this.#screen.h / 2 };
  }

  #showOnScreen(box: Box): void {
    const { camera } = this.#state;
    const [from, to] = [toCanvas(camera, { x: 0, y: 0 }), toCanvas(camera, asPoint(this.#screen))];
    const middle = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const isSeen = middle.x > from.x && middle.x < to.x && middle.y > from.y && middle.y < to.y;
    if (!isSeen) this.#set({ camera: centerOn(camera, middle, this.#screen) });
  }

  #startGesture(
    start: GestureStart,
    shift: boolean,
    touch: boolean,
    wasWriting: boolean,
  ): Gesture | null {
    const { tool } = this.#state;
    switch (tool) {
      case 'hand':
        return panGesture(start);
      case 'rect':
        return rectGesture(start, this.#newElement());
      case 'arrow':
        return arrowGesture(start, this.#newElement());
      case 'path':
        return penGesture(start, this.#newElement());
      case 'erase':
        return eraseGesture(start);
      case 'text':
        // The text starts where the mouse is let go. Before that, the page takes the focus away.
        return { move: () => ({}), end: () => ({}) };
      case 'select':
        return this.#startSelecting(start, shift, touch, wasWriting);
    }
  }

  #startSelecting(
    start: GestureStart,
    shift: boolean,
    touch: boolean,
    wasWriting: boolean,
  ): Gesture | null {
    const { selection, camera } = start.state;
    const { from, reach } = start;
    const near = handlesOf(this.selected(), camera).find(
      ({ at }) => Math.hypot(at.x - from.x, at.y - from.y) <= reach + 4,
    );
    if (near) return this.#startHandle(start, near.id);

    const hit = elementAt(start.elements, toCanvas(camera, from), reach / camera.zoom);
    if (!hit) {
      if (touch) {
        this.#set({ selection: NOTHING });
        return panGesture(start);
      }
      if (!shift && !wasWriting) this.#set({ selection: NOTHING });
      return areaGesture(start, shift);
    }
    if (shift) {
      const next = new Set(selection);
      if (!next.delete(hit.id)) next.add(hit.id);
      this.#set({ selection: next });
    } else if (!selection.has(hit.id)) {
      this.#set({ selection: new Set([hit.id]) });
    }
    return dragGesture({ ...start, state: this.#state });
  }

  #startHandle(start: GestureStart, handle: HandleId): Gesture | null {
    if (isCorner(handle)) return resizeGesture(start, handle);
    const [arrow] = this.selected();
    if (!arrow) return null;
    const points = pointsOnCanvas(arrow);
    const other = handle === 'start' ? points.at(-1) : points[0];
    return other ? arrowEndGesture(start, arrow, other, handle) : null;
  }

  #newElement(): NewElement {
    const [z = ''] = placesInFront(this.drawing.getElements(), 1);
    return { id: this.#tools.newId(), z, style: this.#state.style };
  }

  #startText(point: Point): void {
    const start = this.#newElement();
    const { w, h } = this.#tools.measure('', FONT_SIZES[start.style.size]);
    const box = { x: point.x, y: point.y - h / 2, w, h };
    this.#newText = { ...start, type: 'text', box, points: [], text: '' };
    this.#set({
      tool: 'select',
      writing: start.id,
      selection: new Set([start.id]),
      live: new Map([[start.id, this.#newText]]),
    });
  }

  /** A text is as large as its words. Everything else keeps its box. */
  #textBox({ type, text, style, box }: DrawingElement): Pick<ElementFields, 'box'> | object {
    if (type !== 'text') return {};
    return { box: { ...box, ...this.#tools.measure(text, FONT_SIZES[style.size]) } };
  }

  #restack(places: (elements: readonly DrawingElement[], count: number) => string[]): void {
    const { selection } = this.#state;
    const moved = this.selected();
    if (moved.length === 0) return;
    const others = this.drawing.getElements().filter(({ id }) => !selection.has(id));
    const free = places(others, moved.length);
    const change = moved.map(({ id, z }, index) => [id, { z: free[index] ?? z }] as const);
    this.#store({ change: new Map(change) });
  }

  /** Changes with the same `step` in a row are undone together. */
  #store(change: Parameters<StoredDrawing['apply']>[0], step = ''): void {
    if (this.isReadOnly) return;
    this.drawing.apply(change, { continues: step !== '' && step === this.#lastStep });
    this.#lastStep = step;
  }

  /** Someone else may have deleted what is selected here. */
  #afterChange(): void {
    const { selection, writing } = this.#state;
    const isGone = (id: string) => !this.drawing.get(id) && this.#newText?.id !== id;
    if ([...selection].some(isGone)) {
      this.#set({ selection: new Set([...selection].filter((id) => !isGone(id))) });
    }
    if (writing !== null && isGone(writing)) this.#set({ writing: null });
  }

  #set(change: Partial<EditorState>): void {
    this.#state = { ...this.#state, ...change };
    for (const listener of this.#listeners) listener();
  }
}

export function canHoldText({ type }: DrawingElement): boolean {
  return type === 'rect' || type === 'text';
}

function centerOn(camera: Camera, { x, y }: Point, { w, h }: Size): Camera {
  return { ...camera, x: x - w / 2 / camera.zoom, y: y - h / 2 / camera.zoom };
}

function asPoint({ w, h }: Size): Point {
  return { x: w, y: h };
}
