import { deleteDB, openDB, type IDBPDatabase } from 'idb';
import { EditJournal, type JournalStorage } from './edit-journal';
import { LOCAL_SCHEMA_VERSION, upgradeLocalSchema, type LocalSchema } from './schema';

export type StoreEvent =
  | { type: 'pages-changed' }
  | { type: 'tasks-changed' }
  /** A change to the page list waits for the server. */
  | { type: 'command-added' }
  /** `unsent` is false for updates that came from the server. */
  | { type: 'document-updated'; pageId: string; update: Uint8Array; unsent: boolean }
  /** The page was put aside and starts over. Open copies of it are of no use any more. */
  | { type: 'content-replaced'; pageId: string }
  | { type: 'workspaces-changed' }
  /** There is something to decide about refused edits, or it was decided. */
  | { type: 'refused-changed' }
  /** An image is stored here and waits for the server. */
  | { type: 'image-added'; pageId: string }
  /** Images that were missing on the server may be there now. */
  | { type: 'images-arrived' }
  /** The server has confirmed edits of this page. */
  | { type: 'edits-sent'; pageId: string };

type StoreListener = (event: StoreEvent, fromOtherTab: boolean) => void;

/** Everything one account has on this device. Open tabs share it and hear each other's changes. */
export class LocalStore {
  readonly db: IDBPDatabase<LocalSchema>;
  /** Null where there is no `localStorage`, as in tests. */
  readonly journal: EditJournal | null;
  readonly #name: string;
  readonly #listeners = new Set<StoreListener>();
  readonly #channel: BroadcastChannel;

  private constructor(name: string, db: IDBPDatabase<LocalSchema>, journal: EditJournal | null) {
    this.db = db;
    this.journal = journal;
    this.#name = name;
    this.#channel = new BroadcastChannel(name);
    this.#channel.onmessage = (message: MessageEvent<StoreEvent>) =>
      this.#notify(message.data, true);
  }

  static async open(userId: string, journalStorage?: JournalStorage): Promise<LocalStore> {
    const name = `folio-${userId}`;
    const db = await openDB<LocalSchema>(name, LOCAL_SCHEMA_VERSION, {
      upgrade: (database, oldVersion, _newVersion, transaction) => {
        // Aborting makes `openDB` fail, and the old version stays as it was.
        upgradeLocalSchema(database, oldVersion, transaction).catch(() => transaction.abort());
      },
      // Another tab is deleting or upgrading the database. Staying connected would block it.
      blocking: (_currentVersion, _newVersion, event) => (event.target as IDBDatabase).close(),
    });
    const journal = journalStorage ? new EditJournal(journalStorage, name) : null;
    return new LocalStore(name, db, journal);
  }

  subscribe(listener: StoreListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Tells this tab and the others. Call it after the transaction completes, never before. */
  publish(event: StoreEvent): void {
    this.#channel.postMessage(event);
    this.#notify(event, false);
  }

  close(): void {
    this.#channel.close();
    this.#listeners.clear();
    this.db.close();
  }

  /** Removes this account's notes from the device. Edits that were not synced are lost. */
  async erase(): Promise<void> {
    this.close();
    this.journal?.clear();
    await deleteDB(this.#name);
  }

  #notify(event: StoreEvent, fromOtherTab: boolean): void {
    for (const listener of this.#listeners) listener(event, fromOtherTab);
  }
}
