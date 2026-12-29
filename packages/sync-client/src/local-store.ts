import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { LOCAL_SCHEMA_VERSION, type LocalSchema } from './schema';

export type StoreEvent =
  { type: 'pages-changed' } | { type: 'document-updated'; pageId: string; update: Uint8Array };

type StoreListener = (event: StoreEvent) => void;

/** Everything one account has on this device. Open tabs share it and hear each other's changes. */
export class LocalStore {
  readonly db: IDBPDatabase<LocalSchema>;
  readonly #name: string;
  readonly #listeners = new Set<StoreListener>();
  readonly #channel: BroadcastChannel;

  private constructor(name: string, db: IDBPDatabase<LocalSchema>) {
    this.db = db;
    this.#name = name;
    this.#channel = new BroadcastChannel(name);
    this.#channel.onmessage = (message: MessageEvent<StoreEvent>) => this.#notify(message.data);
  }

  static async open(userId: string): Promise<LocalStore> {
    const name = `folio-${userId}`;
    const db = await openDB<LocalSchema>(name, LOCAL_SCHEMA_VERSION, {
      upgrade(database) {
        database.createObjectStore('pages', { keyPath: 'id' });
        const updates = database.createObjectStore('updates', { autoIncrement: true });
        updates.createIndex('byPage', 'pageId');
        database.createObjectStore('commands', { autoIncrement: true });
      },
      // Another tab is deleting or upgrading the database. Staying connected would block it.
      blocking: (_currentVersion, _newVersion, event) => (event.target as IDBDatabase).close(),
    });
    return new LocalStore(name, db);
  }

  subscribe(listener: StoreListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Tells this tab and the others. Call it after the transaction completes, never before. */
  publish(event: StoreEvent): void {
    this.#channel.postMessage(event);
    this.#notify(event);
  }

  close(): void {
    this.#channel.close();
    this.#listeners.clear();
    this.db.close();
  }

  /** Removes this account's notes from the device. Edits that were not synced are lost. */
  async erase(): Promise<void> {
    this.close();
    await deleteDB(this.#name);
  }

  #notify(event: StoreEvent): void {
    for (const listener of this.#listeners) listener(event);
  }
}
