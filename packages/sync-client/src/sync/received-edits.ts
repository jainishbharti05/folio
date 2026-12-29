import * as Y from 'yjs';
import { saveReceived } from '../document-rows';
import type { LocalStore } from '../local-store';

/**
 * Stores what others wrote. Edits that arrive while a write to the disk is running are merged
 * into the next one, so a busy page causes fewer writes and fewer updates of the screen.
 *
 * Edits lost here, because the tab closes, are not lost for good: the next connection asks the
 * server for everything that isn't on the disk.
 */
export class ReceivedEdits {
  readonly #store: LocalStore;
  readonly #waiting = new Map<string, Uint8Array[]>();

  constructor(store: LocalStore) {
    this.#store = store;
  }

  async add(pageId: string, update: Uint8Array): Promise<void> {
    const waiting = this.#waiting.get(pageId);
    if (waiting) {
      waiting.push(update);
      return;
    }
    const updates = [update];
    this.#waiting.set(pageId, updates);
    try {
      while (updates.length > 0) {
        await saveReceived(this.#store, pageId, mergeUpdates(updates.splice(0)));
      }
    } finally {
      this.#waiting.delete(pageId);
    }
  }
}

function mergeUpdates(updates: Uint8Array[]): Uint8Array {
  const [first] = updates;
  return first && updates.length === 1 ? first : Y.mergeUpdates(updates);
}
