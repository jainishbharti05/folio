import { parseElement, type DrawingElement, type Point } from '@folio/document';
import type { Pointing } from '@folio/protocol';
import type { Other, Presence } from '@folio/sync-client';
import type { DrawingEditor } from './drawing-editor';

type Changes = NonNullable<NonNullable<Pointing['drawing']>['changes']>;

/** More would be a lot of data twenty times a second. Others then see them move at the end. */
const MOST_ELEMENTS = 100;
const MOST_NUMBERS = 1_000;
/** The stored change takes longer to arrive than the last live one. This covers the time between. */
const KEEP_MS = 800;

/** Shows others the mouse and what is being drawn or moved, before any of it is stored. */
export class LiveSharing {
  readonly #editor: DrawingEditor;
  readonly #presence: Presence;
  readonly #stopListening: () => void;
  #at: Point | null = null;
  #changes: Changes = [];
  #live = new Map() as ReadonlyMap<string, DrawingElement>;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(editor: DrawingEditor, presence: Presence) {
    this.#editor = editor;
    this.#presence = presence;
    this.#stopListening = editor.subscribe(() => this.#follow());
  }

  /** On the canvas. Null when the mouse leaves. */
  pointAt(at: Point | null): void {
    this.#at = at && { x: Math.round(at.x), y: Math.round(at.y) };
    this.#share();
  }

  close(): void {
    this.#stopListening();
    clearTimeout(this.#timer);
    this.#presence.point({ drawing: null });
  }

  #follow(): void {
    const { live } = this.#editor.getState();
    if (live === this.#live) return;
    this.#live = live;
    clearTimeout(this.#timer);
    if (live.size > 0) {
      this.#changes = live.size > MOST_ELEMENTS ? [] : Array.from(live.values(), this.#describe);
      this.#share();
    } else {
      this.#timer = setTimeout(() => {
        this.#changes = [];
        this.#share();
      }, KEEP_MS);
    }
  }

  /** The whole element if it is new, otherwise only what a gesture can change. */
  readonly #describe = (element: DrawingElement): Changes[number] => {
    const stored = this.#editor.drawing.get(element.id);
    if (!stored) return { ...element, points: thinOut(element.points) };
    const { id, box, points } = element;
    return points === stored.points ? { id, box } : { id, box, points };
  };

  #share(): void {
    const drawing = { id: this.#editor.drawing.id, at: this.#at, changes: this.#changes };
    this.#presence.point({ drawing });
  }
}

/** Leaves out points in between, evenly. The end stays, because that is where the pen is. */
function thinOut(points: readonly number[]): readonly number[] {
  if (points.length <= MOST_NUMBERS) return points;
  const step = Math.ceil(points.length / MOST_NUMBERS);
  const last = points.length / 2 - 1;
  return points.filter((_number, index) => {
    const point = Math.floor(index / 2);
    return point % step === 0 || point === last;
  });
}

/** What everyone is drawing and moving here right now, on top of what is stored. */
export function withLiveChanges(
  stored: readonly DrawingElement[],
  drawingId: string,
  others: readonly Other[],
  mine: ReadonlyMap<string, DrawingElement>,
): readonly DrawingElement[] {
  const changes = others.flatMap(({ pointing: { drawing } }) =>
    drawing?.id === drawingId ? (drawing.changes ?? []) : [],
  );
  if (changes.length === 0 && mine.size === 0) return stored;

  const elements = new Map(stored.map((element) => [element.id, element]));
  for (const change of changes) {
    const id = typeof change['id'] === 'string' ? change['id'] : '';
    // Without a stored element, only a new one is complete enough to be shown.
    const element = parseElement(id, { ...elements.get(id), ...change });
    if (element) elements.set(id, element);
  }
  for (const [id, element] of mine) elements.set(id, element);
  return [...elements.values()];
}
