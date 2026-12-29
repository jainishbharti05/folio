import { fromBase64, toBase64 } from 'lib0/buffer';

/** The part of `localStorage` this needs. */
export type JournalStorage = Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>;

export interface JournalEntry {
  key: string;
  pageId: string;
  update: Uint8Array;
}

/** A paste this large would slow typing down. It then depends on IndexedDB alone. */
const LARGEST_UPDATE = 100_000;

/**
 * Edits on their way into IndexedDB. A browser may drop a write that has started when the tab
 * closes, which loses the last letters. `localStorage` writes at once, so each edit is there
 * until IndexedDB confirms it. What is left over is recovered at the next start.
 */
export class EditJournal {
  readonly #storage: JournalStorage;
  readonly #prefix: string;

  constructor(storage: JournalStorage, name: string) {
    this.#storage = storage;
    this.#prefix = `${name}/unsaved/`;
  }

  /** Returns a function that forgets the edit again. */
  keep(pageId: string, update: Uint8Array): () => void {
    const key = `${this.#prefix}${pageId}/${crypto.randomUUID()}`;
    if (update.length > LARGEST_UPDATE) return () => undefined;
    try {
      this.#storage.setItem(key, toBase64(update));
    } catch {
      // It is full. IndexedDB still gets the edit.
    }
    return () => this.#storage.removeItem(key);
  }

  readAll(): JournalEntry[] {
    return this.#keys().flatMap((key) => {
      const [pageId] = key.slice(this.#prefix.length).split('/');
      const value = this.#storage.getItem(key);
      return pageId && value ? [{ key, pageId, update: fromBase64(value) }] : [];
    });
  }

  remove(key: string): void {
    this.#storage.removeItem(key);
  }

  clear(): void {
    for (const key of this.#keys()) this.remove(key);
  }

  #keys(): string[] {
    return Array.from({ length: this.#storage.length }, (_, index) => this.#storage.key(index))
      .filter((key) => key !== null)
      .filter((key) => key.startsWith(this.#prefix));
  }
}
