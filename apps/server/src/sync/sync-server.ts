import {
  appendUpdates,
  getEffectiveRole,
  getEffectiveRoles,
  listPeopleWithAccess,
  loadDocument,
  saveSummary,
  type Database,
} from '@folio/db';
import { encodeServerMessage, LIMITS, SYNC_PATH, type Person } from '@folio/protocol';
import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Hosting } from '../hosting';
import type { Bus } from './bus';
import { CLOSE, Connection } from './connection';
import type { RoomStorage } from './room';
import { Rooms } from './rooms';

export interface SyncServerOptions {
  app: FastifyInstance;
  db: Database;
  appOrigin: string;
  /** To the other servers, if there are any. */
  bus: Bus;
  hosting: Hosting;
  /** The signed-in person, or null. */
  authenticate: (request: IncomingMessage) => Promise<Person | null>;
}

/** A device that reads this slowly is cut off. It catches up when it reconnects. */
const MAX_WAITING_BYTES = 8 * 1024 * 1024;
const MESSAGE_OVERHEAD_BYTES = 1024;
const HEARTBEAT_MS = 30_000;
/** How late an edit can be when the news of it was lost between servers. */
const CATCH_UP_MS = 10_000;
/** The channel for changes in lists. A message is the ids of the people who should look. */
const LISTS = 'lists';

interface Client {
  connection: Connection;
  socket: WebSocket;
  request: IncomingMessage;
  answered: boolean;
}

/** Accepts sockets, checks who they are, and passes news to the right people. */
export class SyncServer {
  readonly #options: SyncServerOptions;
  readonly #log: FastifyBaseLogger;
  readonly #rooms: Rooms;
  readonly #clients = new Set<Client>();
  readonly #sockets = new WebSocketServer({
    noServer: true,
    maxPayload: LIMITS.updateBytes + MESSAGE_OVERHEAD_BYTES,
  });
  readonly #heartbeat: NodeJS.Timeout;
  readonly #catchUpTimer: NodeJS.Timeout | undefined;

  constructor(options: SyncServerOptions) {
    const { app, db, bus } = options;
    this.#options = options;
    this.#log = app.log;
    const storage: RoomStorage = {
      load: (pageId, known) => loadDocument(db, pageId, known),
      append: async (pageId, updates, schemaVersion) => {
        try {
          return await appendUpdates(db, pageId, updates, schemaVersion);
        } catch (error) {
          this.#log.error({ err: error, pageId }, 'Edits could not be stored');
          throw error;
        }
      },
      saveSummary: async (pageId, summary) => {
        await saveSummary(db, pageId, summary);
        await this.announceListChange(pageId);
      },
    };
    this.#rooms = new Rooms(storage, bus);
    app.server.on('upgrade', (request, socket, head) => void this.#upgrade(request, socket, head));
    app.addHook('preClose', () => this.#close());
    this.#heartbeat = setInterval(() => void this.#checkEveryone(), HEARTBEAT_MS);
    if (bus.hasOthers) {
      this.#listenToServers();
      this.#catchUpTimer = setInterval(() => void this.#catchUp(), CATCH_UP_MS);
    }
  }

  /** Tells everyone who has the page in their list. */
  async announceListChange(pageId: string): Promise<void> {
    await this.announceTo(await listPeopleWithAccess(this.#options.db, pageId));
  }

  /** Tells these people that their list changed, and checks at once what they may still do. */
  async announceTo(userIds: readonly string[]): Promise<void> {
    this.#options.bus.publish(LISTS, Buffer.from(userIds.join()));
    await this.#announceHere(userIds);
  }

  #listenToServers(): void {
    const { bus } = this.#options;
    void bus.subscribe(LISTS, (message) => {
      this.#announceHere(Buffer.from(message).toString().split(',')).catch((error: unknown) =>
        this.#log.warn({ err: error }, 'A list change could not be passed on'),
      );
    });
    bus.onReturn(() => {
      void this.#catchUp();
      this.#refreshLists();
    });
  }

  async #catchUp(): Promise<void> {
    try {
      const updates = await this.#rooms.catchUp();
      if (updates > 0) this.#log.info({ updates }, 'Got edits that other servers had stored');
    } catch (error) {
      this.#log.warn({ err: error }, 'Could not look for edits from other servers');
    }
  }

  /** News of lists may be lost, so every device asks for its list again. */
  #refreshLists(): void {
    for (const { connection } of this.#clients) connection.send({ type: 'list-changed' });
  }

  async #announceHere(userIds: readonly string[]): Promise<void> {
    const people = new Set(userIds);
    await Promise.all(
      [...this.#clients]
        .filter(({ connection }) => people.has(connection.userId))
        .map(async ({ connection }) => {
          connection.send({ type: 'list-changed' });
          await connection.refreshRoles();
        }),
    );
  }

  async #upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    socket.on('error', (error) => this.#log.debug({ err: error }, 'A socket broke early'));
    try {
      const { appOrigin, authenticate } = this.#options;
      if (request.url !== SYNC_PATH) {
        refuse(socket, '404 Not Found');
        return;
      }
      // Browsers send cookies with sockets opened by any website, so this check is the guard.
      if (request.headers.origin !== appOrigin) {
        refuse(socket, '403 Forbidden');
        return;
      }
      const person = await authenticate(request);
      if (!person) {
        refuse(socket, '401 Unauthorized');
        return;
      }
      this.#sockets.handleUpgrade(request, socket, head, (accepted) =>
        this.#connect(accepted, request, person),
      );
    } catch (error) {
      this.#log.error({ err: error }, 'A socket could not be accepted');
      refuse(socket, '500 Internal Server Error');
    }
  }

  #connect(socket: WebSocket, request: IncomingMessage, person: Person): void {
    const { db, hosting } = this.#options;
    const connection = new Connection(
      person,
      {
        send: (message) => {
          if (socket.bufferedAmount > MAX_WAITING_BYTES) socket.terminate();
          else socket.send(encodeServerMessage(message));
        },
        close: (code, reason) => socket.close(code, reason),
      },
      {
        rooms: this.#rooms,
        loadDocument: (pageId) => loadDocument(db, pageId),
        getRole: (pageId, user) => getEffectiveRole(db, pageId, user),
        getRoles: (pageIds, user) => getEffectiveRoles(db, pageIds, user),
        onError: (error) => this.#log.error({ err: error }, 'A sync message failed'),
      },
    );
    const client: Client = { connection, socket, request, answered: true };
    this.#clients.add(client);
    socket.on('message', (data) => connection.receive(toBytes(data)));
    socket.on('pong', () => (client.answered = true));
    socket.on('error', (error) => this.#log.debug({ err: error }, 'A socket broke'));
    const { longestConnectionMs, onConnection } = hosting;
    // Not all at the same moment, so the app of one person is back before the next one leaves.
    const limit =
      longestConnectionMs &&
      setTimeout(
        () => socket.close(CLOSE.goingAway, 'Connect again'),
        longestConnectionMs * (1 - Math.random() / 10),
      );
    const closed = new Promise<void>((resolve) => {
      socket.on('close', () => {
        clearTimeout(limit);
        this.#clients.delete(client);
        connection.dispose();
        resolve();
      });
    });
    onConnection?.(closed.then(() => this.#rooms.settleEmpty()));
  }

  /** Finds dead sockets, ended sessions, and role changes whose news was lost. */
  async #checkEveryone(): Promise<void> {
    if (!this.#options.bus.isConnected()) this.#refreshLists();
    await Promise.all(
      [...this.#clients].map(async (client) => {
        if (!client.answered) {
          client.socket.terminate();
          return;
        }
        client.answered = false;
        client.socket.ping();
        try {
          const person = await this.#options.authenticate(client.request);
          if (person?.id === client.connection.userId) await client.connection.refreshRoles();
          else client.socket.close(CLOSE.notAllowed, 'Signed out');
        } catch (error) {
          this.#log.warn({ err: error }, 'A connection could not be checked');
        }
      }),
    );
  }

  async #close(): Promise<void> {
    clearInterval(this.#heartbeat);
    clearInterval(this.#catchUpTimer);
    for (const { socket, connection } of this.#clients) {
      connection.dispose();
      socket.close(CLOSE.goingAway, 'The server is restarting');
    }
    await this.#rooms.close();
    for (const { socket } of this.#clients) socket.terminate();
    this.#sockets.close();
    this.#options.bus.close();
  }
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function toBytes(data: Buffer | ArrayBuffer | Buffer[]): Uint8Array {
  if (Array.isArray(data)) return Buffer.concat(data);
  return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}
