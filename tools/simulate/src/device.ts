import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { DEFAULT_COVER, getBody } from '@folio/document';
import { commandResultSchema, pageListSchema } from '@folio/protocol';
import * as Y from 'yjs';
import {
  createImageApi,
  Images,
  LocalStore,
  OpenDocument,
  PageList,
  RefusedPages,
  SignedOut,
  SyncEngine,
  type ServerApi,
} from '@folio/sync-client';
import type { Person, ServerClient } from './server-client';

const pageListTools = { newId: randomUUID, now: () => Date.now(), newCover: () => DEFAULT_COVER };

/** A browser of its own: own storage, own connection, no screen. */
export class Device {
  readonly store: LocalStore;
  readonly list: PageList;
  readonly sync: SyncEngine;
  readonly images: Images;
  readonly refused: RefusedPages;

  private constructor(
    server: ServerClient,
    person: Person,
    store: LocalStore,
    list: PageList,
    refused: RefusedPages,
  ) {
    this.store = store;
    this.list = list;
    this.refused = refused;
    const send = async (path: string, body?: unknown): Promise<unknown> => {
      const response = await server.request(path, person.cookie, body);
      if (response.status === 401) throw new SignedOut();
      if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      return response.json();
    };
    const images = createImageApi((path, init) => server.fetch(path, person.cookie, init));
    const api: ServerApi = {
      ...images,
      listPages: async () => pageListSchema.parse(await send('/api/pages')).pages,
      sendCommand: async (command) =>
        commandResultSchema.parse(await send('/api/page-commands', command)),
    };
    this.images = new Images(store, api, () => Date.now());
    this.sync = new SyncEngine({
      store,
      api,
      openSocket: () => server.openSocket(person.cookie),
      newId: randomUUID,
      now: () => Date.now(),
      random: () => 0,
    });
  }

  static async create(server: ServerClient, person: Person): Promise<Device> {
    const store = await LocalStore.open(randomUUID());
    const list = await PageList.open(store, pageListTools);
    const refused = await RefusedPages.open(store, {
      ...pageListTools,
      personalWorkspaceId: person.workspaceId,
    });
    const device = new Device(server, person, store, list, refused);
    device.sync.start();
    return device;
  }

  /** Opens a page as its screen would: once it is listed. The content may still have to arrive. */
  async open(pageId: string): Promise<Screen> {
    while (!this.list.getPages().some((page) => page.id === pageId)) await pause();
    const leave = this.sync.watch(pageId);
    for (;;) {
      const document = await OpenDocument.open(this.store, pageId, { now: () => Date.now() });
      if (document) {
        const stopSharing = this.sync.sharePresence(pageId, document.presence);
        return new Screen(document, () => {
          stopSharing();
          leave();
        });
      }
      await pause();
    }
  }

  close(): void {
    this.sync.stop();
    this.list.close();
    this.refused.close();
    this.store.close();
  }
}

function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

export class Screen {
  readonly document: OpenDocument;
  readonly #leave: () => void;

  constructor(document: OpenDocument, leave: () => void) {
    this.document = document;
    this.#leave = leave;
  }

  /** The names of the others who have the page open. */
  get others(): string[] {
    return this.document.presence.getOthers().map(({ person }) => person.name);
  }

  get title(): Y.Text {
    return this.document.doc.getText('title');
  }

  /** Adds a paragraph at the start, so two people writing at once touch the same place. */
  write(text: string): void {
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText(text)]);
    getBody(this.document.doc).insert(0, [paragraph]);
  }

  read(): string {
    return getBody(this.document.doc).toJSON();
  }

  async close(): Promise<void> {
    this.#leave();
    await this.document.close();
  }
}
