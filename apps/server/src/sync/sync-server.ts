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
import { CLOSE, Connection } from './connection';
import { Rooms } from './rooms';

export interface SyncServerOptions {
  app: FastifyInstance;
  db: Database;
  appOrigin: string;
  /** The signed-in person, or null. */
  authenticate: (request: IncomingMessage) => Promise<Person | null>;
}

/** A device that reads this slowly is cut off. It catches up when it reconnects. */
const MAX_WAITING_BYTES = 8 * 1024 * 1024;
const MESSAGE_OVERHEAD_BYTES = 1024;
const HEARTBEAT_MS = 30_000;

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

  constructor(options: SyncServerOptions) {
    const { app, db } = options;
    this.#options = options;
    this.#log = app.log;
    this.#rooms = new Rooms({
      load: (pageId) => loadDocument(db, pageId),
      append: async (pageId, updates, schemaVersion) => {
        try {
          await appendUpdates(db, pageId, updates, schemaVersion);
        } catch (error) {
          this.#log.error({ err: error, pageId }, 'Edits could not be stored');
          throw error;
        }
      },
      saveSummary: async (pageId, summary) => {
        await saveSummary(db, pageId, summary);
        await this.announceListChange(pageId);
      },
    });
    app.server.on('upgrade', (request, socket, head) => void this.#upgrade(request, socket, head));
    app.addHook('preClose', () => this.#close());
    this.#heartbeat = setInterval(() => void this.#checkEveryone(), HEARTBEAT_MS);
  }

  /** Tells everyone who has the page in their list, and checks what they may still do. */
  async announceListChange(pageId: string): Promise<void> {
    const people = new Set(await listPeopleWithAccess(this.#options.db, pageId));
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
    const { db } = this.#options;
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
    socket.on('close', () => {
      this.#clients.delete(client);
      connection.dispose();
    });
  }

  /** Finds dead sockets, ended sessions, and role changes whose news was lost. */
  async #checkEveryone(): Promise<void> {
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
    for (const { socket, connection } of this.#clients) {
      connection.dispose();
      socket.close(CLOSE.goingAway, 'The server is restarting');
    }
    await this.#rooms.close();
    for (const { socket } of this.#clients) socket.terminate();
    this.#sockets.close();
  }
}

function refuse(socket: Duplex, status: string): void {
  socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}

function toBytes(data: Buffer | ArrayBuffer | Buffer[]): Uint8Array {
  if (Array.isArray(data)) return Buffer.concat(data);
  return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}
