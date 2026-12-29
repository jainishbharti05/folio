import { personSchema, pointingSchema, type Person, type Pointing } from '@folio/protocol';
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate } from 'y-protocols/awareness';
import type * as Y from 'yjs';

/** Another tab with the same page open. It can be the same person on another device. */
export interface Other {
  clientId: number;
  person: Person;
  pointing: Pointing;
}

type Send = (presence: Uint8Array) => void;

/** At most 20 messages a second, however fast the mouse is. */
const SEND_EVERY_MS = 50;

/**
 * Who has a page open and what they point at. Lives as long as the open document, is never
 * stored, and is empty without a connection.
 */
export class Presence {
  /** For the editor, which reads and writes the cursors in the text itself. */
  readonly awareness: Awareness;
  readonly #listeners = new Set<() => void>();
  #others: readonly Other[] = [];
  #send: Send | null = null;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #hasNews = false;

  constructor(doc: Y.Doc) {
    this.awareness = new Awareness(doc);
    this.awareness.on('update', this.#onUpdate);
    this.awareness.on('change', this.#onChange);
  }

  /** A new array after every change. */
  readonly getOthers = (): readonly Other[] => this.#others;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Tells the others what this tab points at. Fields that aren't given stay as they are. */
  point(pointing: Pointing): void {
    const current = this.awareness.getLocalState();
    if (current) this.awareness.setLocalState({ ...current, ...pointing });
  }

  /** Someone who looks at another tab isn't here. */
  setVisible(isVisible: boolean): void {
    if (isVisible === (this.awareness.getLocalState() !== null)) return;
    this.awareness.setLocalState(isVisible ? {} : null);
  }

  /** The page is open on the server. */
  connect(send: Send): void {
    this.#send = send;
    // Says it again with a higher clock, because the server may have announced that this tab left.
    this.awareness.setLocalState(this.awareness.getLocalState());
  }

  /** This tab closes the page. */
  leave(): void {
    this.awareness.setLocalState(null);
    clearTimeout(this.#timer);
    this.#sendNews();
    this.disconnect();
  }

  /** Without a connection nobody knows who is here. */
  disconnect(): void {
    this.#send = null;
    clearTimeout(this.#timer);
    this.#timer = undefined;
    const { states, meta, clientID } = this.awareness;
    const removed = [...states.keys()].filter((id) => id !== clientID);
    for (const id of removed) {
      states.delete(id);
      // Forgets the clock too, or their unchanged state would look old after reconnecting.
      meta.delete(id);
    }
    if (removed.length === 0) return;
    this.awareness.emit('change', [{ added: [], updated: [], removed }, this]);
  }

  receive(presence: Uint8Array): void {
    applyAwarenessUpdate(this.awareness, presence, this);
  }

  close(): void {
    this.disconnect();
    this.#listeners.clear();
    this.awareness.destroy();
  }

  readonly #onUpdate = (_changes: unknown, origin: unknown): void => {
    if (origin !== 'local') return;
    this.#hasNews = true;
    if (!this.#timer) this.#sendNews();
  };

  /** Sends at once, and then waits a moment before it sends again. */
  #sendNews(): void {
    this.#timer = undefined;
    if (!this.#send || !this.#hasNews) return;
    this.#hasNews = false;
    this.#send(encodeAwarenessUpdate(this.awareness, [this.awareness.clientID]));
    this.#timer = setTimeout(() => this.#sendNews(), SEND_EVERY_MS);
  }

  readonly #onChange = (): void => {
    this.#others = [...this.awareness.getStates()].flatMap(([clientId, state]) => {
      const person = personSchema.safeParse(state['user']);
      const pointing = pointingSchema.safeParse(state);
      return clientId !== this.awareness.clientID && person.success && pointing.success
        ? [{ clientId, person: person.data, pointing: pointing.data }]
        : [];
    });
    for (const listener of this.#listeners) listener();
  };
}
