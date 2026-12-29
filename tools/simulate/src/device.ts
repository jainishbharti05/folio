import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createTestDatabase, type TestDatabase } from '@folio/db/testing';
import { DEFAULT_COVER, getBody } from '@folio/document';
import { commandResultSchema, pageListSchema, SYNC_PATH } from '@folio/protocol';
import { createApp } from '@folio/server/app';
import { WebSocket as NodeWebSocket } from 'ws';
import * as Y from 'yjs';
import {
  LocalStore,
  OpenDocument,
  PageList,
  SignedOut,
  SyncEngine,
  type ServerApi,
} from '@folio/sync-client';

const ORIGIN = 'http://localhost:8080';

/** The real server on a database of its own. It can stop and come back on the same port. */
export class TestServer {
  readonly database: TestDatabase;
  #app: ReturnType<typeof createApp> | null = null;
  #port = 0;

  private constructor(database: TestDatabase) {
    this.database = database;
  }

  static async create(): Promise<TestServer> {
    const server = new TestServer(await createTestDatabase());
    await server.start();
    return server;
  }

  get port(): number {
    return this.#port;
  }

  async start(): Promise<void> {
    this.#app = createApp({
      host: '127.0.0.1',
      port: this.#port,
      appOrigin: ORIGIN,
      databaseUrl: this.database.url,
      authSecret: 'test-secret-'.repeat(4),
      google: null,
      github: null,
      developmentSignIn: true,
    });
    await this.#app.listen({ host: '127.0.0.1', port: this.#port });
    this.#port = (this.#app.server.address() as AddressInfo).port;
  }

  async stop(): Promise<void> {
    await this.#app?.close();
    this.#app = null;
  }

  async drop(): Promise<void> {
    await this.stop();
    await this.database.drop();
  }

  async signIn(key: 'asha' | 'ben'): Promise<Person> {
    const response = await this.request('/api/development/sign-in', '', { key });
    const cookie = response.headers
      .getSetCookie()
      .map((value) => value.split(';')[0])
      .join('; ');
    const account = (await (await this.request('/api/account', cookie)).json()) as {
      workspaces: { id: string; kind: string }[];
    };
    const personal = account.workspaces.find(({ kind }) => kind === 'personal');
    if (!personal) throw new Error('There is no personal workspace.');
    return { cookie, workspaceId: personal.id };
  }

  request(path: string, cookie: string, body?: unknown): Promise<Response> {
    return fetch(`http://127.0.0.1:${this.#port}${path}`, {
      headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' },
      ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
    });
  }

  openSocket(cookie: string): WebSocket {
    const url = `ws://127.0.0.1:${this.#port}${SYNC_PATH}`;
    return new NodeWebSocket(url, { origin: ORIGIN, headers: { cookie } }) as unknown as WebSocket;
  }
}

export interface Person {
  cookie: string;
  workspaceId: string;
}

const pageListTools = { newId: randomUUID, now: () => Date.now(), newCover: () => DEFAULT_COVER };

/** A browser of its own: own storage, own connection, no screen. */
export class Device {
  readonly store: LocalStore;
  readonly list: PageList;
  readonly sync: SyncEngine;
  readonly copies: string[] = [];

  private constructor(server: TestServer, person: Person, store: LocalStore, list: PageList) {
    this.store = store;
    this.list = list;
    const send = async (path: string, body?: unknown): Promise<unknown> => {
      const response = await server.request(path, person.cookie, body);
      if (response.status === 401) throw new SignedOut();
      if (!response.ok) throw new Error(`The server answered ${response.status}.`);
      return response.json();
    };
    const api: ServerApi = {
      listPages: async () => pageListSchema.parse(await send('/api/pages')).pages,
      sendCommand: async (command) =>
        commandResultSchema.parse(await send('/api/page-commands', command)),
    };
    this.sync = new SyncEngine({
      store,
      api,
      openSocket: () => server.openSocket(person.cookie),
      personalWorkspaceId: person.workspaceId,
      newId: randomUUID,
      now: () => Date.now(),
      random: () => 0,
      onCopyKept: ({ title }) => this.copies.push(title),
    });
  }

  static async create(server: TestServer, person: Person): Promise<Device> {
    const store = await LocalStore.open(randomUUID());
    const device = new Device(server, person, store, await PageList.open(store, pageListTools));
    device.sync.start();
    return device;
  }

  /** Opens a page as its screen would. The content may still have to arrive. */
  async open(pageId: string): Promise<Screen> {
    const leave = this.sync.watch(pageId);
    for (;;) {
      const document = await OpenDocument.open(this.store, pageId, { now: () => Date.now() });
      if (document) return new Screen(document, leave);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  close(): void {
    this.sync.stop();
    this.list.close();
    this.store.close();
  }
}

export class Screen {
  readonly document: OpenDocument;
  readonly #leave: () => void;

  constructor(document: OpenDocument, leave: () => void) {
    this.document = document;
    this.#leave = leave;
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
