import {
  addElement,
  byStacking,
  changeElement,
  elementIdOf,
  getDrawings,
  listElements,
  readElement,
  removeElement,
  type DrawingElement,
  type ElementFields,
} from '@folio/document';
import * as Y from 'yjs';

/** The changes that one gesture makes. They are stored together and undone together. */
export interface DrawingChange {
  add?: readonly DrawingElement[];
  change?: ReadonlyMap<string, Partial<ElementFields>>;
  remove?: Iterable<string>;
}

/** One drawing in the open document, with its own undo. Undo leaves other people's work alone. */
export class StoredDrawing {
  readonly id: string;
  readonly #doc: Y.Doc;
  readonly #undo: Y.UndoManager;
  readonly #listeners = new Set<() => void>();
  readonly #byId = new Map<string, DrawingElement>();
  #elements: readonly DrawingElement[] = [];

  constructor(doc: Y.Doc, drawingId: string) {
    this.id = drawingId;
    this.#doc = doc;
    this.#undo = new Y.UndoManager(getDrawings(doc), {
      trackedOrigins: new Set([this]),
      // Steps end when a new one starts, not after some time.
      captureTimeout: Number.MAX_SAFE_INTEGER,
    });
    for (const element of listElements(doc, drawingId)) this.#byId.set(element.id, element);
    this.#sort();
    getDrawings(doc).observe(this.#onChange);
  }

  /** From back to front. A new array after every change. */
  readonly getElements = (): readonly DrawingElement[] => this.#elements;

  get(elementId: string): DrawingElement | undefined {
    return this.#byId.get(elementId);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** `continues` makes it part of the last undo step, such as the next letter of a text. */
  apply({ add = [], change, remove = [] }: DrawingChange, { continues = false } = {}): void {
    if (!continues) this.#undo.stopCapturing();
    this.#doc.transact(() => {
      for (const element of add) addElement(this.#doc, this.id, element);
      for (const [id, fields] of change ?? []) changeElement(this.#doc, this.id, id, fields);
      for (const id of remove) removeElement(this.#doc, this.id, id);
    }, this);
  }

  undo(): void {
    this.#undo.undo();
  }

  redo(): void {
    this.#undo.redo();
  }

  readonly canUndo = (): boolean => this.#undo.canUndo();
  readonly canRedo = (): boolean => this.#undo.canRedo();

  close(): void {
    getDrawings(this.#doc).unobserve(this.#onChange);
    this.#undo.destroy();
    this.#listeners.clear();
  }

  readonly #onChange = ({ keysChanged }: Y.YMapEvent<unknown>): void => {
    const changed = new Set<string>();
    for (const key of keysChanged as Set<string>) {
      const id = elementIdOf(this.id, key);
      if (id) changed.add(id);
    }
    if (changed.size === 0) return;
    for (const id of changed) {
      const element = readElement(this.#doc, this.id, id);
      if (element) this.#byId.set(id, element);
      else this.#byId.delete(id);
    }
    this.#sort();
    // The undo manager hears about a change after this, so its buttons would be one step behind.
    queueMicrotask(this.#tell);
  };

  #sort(): void {
    this.#elements = [...this.#byId.values()].sort(byStacking);
  }

  readonly #tell = (): void => {
    for (const listener of this.#listeners) listener();
  };
}
