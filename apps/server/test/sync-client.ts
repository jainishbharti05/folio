import {
  decodeServerMessage,
  encodeClientMessage,
  PROTOCOL_VERSION,
  SYNC_PATH,
  type ClientMessage,
  type ServerMessage,
} from '@folio/protocol';
import { SCHEMA_VERSION } from '@folio/document';
import { once } from 'node:events';
import { WebSocket } from 'ws';

type Message<Type extends ServerMessage['type']> = Extract<ServerMessage, { type: Type }>;

interface ConnectOptions {
  port: number;
  origin: string;
  cookie?: string;
}

function openSocket({ port, origin, cookie }: ConnectOptions): WebSocket {
  return new WebSocket(`ws://127.0.0.1:${port}${SYNC_PATH}`, {
    origin,
    headers: cookie ? { cookie } : {},
  });
}

/** The HTTP status with which the server refuses the socket. */
export async function refusedWith(options: ConnectOptions): Promise<number | undefined> {
  const socket = openSocket(options);
  const [, response] = (await once(socket, 'unexpected-response')) as [
    unknown,
    { statusCode?: number },
  ];
  socket.on('error', () => undefined); // Ending a socket that never opened is an error to ws.
  socket.terminate();
  return response.statusCode;
}

/** Speaks the protocol without the app's client, so tests can also send what it never would. */
export class TestClient {
  readonly #socket: WebSocket;
  readonly #inbox: ServerMessage[] = [];
  readonly closed: Promise<number>;
  #wake: (() => void) | undefined;

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.on('message', (data) => {
      this.#inbox.push(decodeServerMessage(data as Buffer));
      this.#wake?.();
    });
    this.closed = new Promise((resolve) => socket.on('close', resolve));
  }

  static async connect(options: ConnectOptions): Promise<TestClient> {
    const socket = openSocket(options);
    const client = new TestClient(socket);
    await once(socket, 'open');
    return client;
  }

  /** Connects and says hello. */
  static async start(options: ConnectOptions, schemaVersion = SCHEMA_VERSION): Promise<TestClient> {
    const client = await TestClient.connect(options);
    client.send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, schemaVersion });
    await client.next('welcome');
    return client;
  }

  send(message: ClientMessage): void {
    this.sendBytes(encodeClientMessage(message));
  }

  sendBytes(data: Uint8Array): void {
    this.#socket.send(data);
  }

  /** The next message of this type. Skips the others. */
  async next<Type extends ServerMessage['type']>(type: Type): Promise<Message<Type>> {
    for (;;) {
      const message = this.#inbox.shift();
      if (message?.type === type) return message as Message<Type>;
      if (!message) await new Promise<void>((resolve) => (this.#wake = resolve));
    }
  }

  async open(
    pageId: string,
    stateVector: Uint8Array = new Uint8Array(),
  ): Promise<Message<'state'>> {
    this.send({ type: 'open', pageId, mode: 'live', stateVector });
    return this.next('state');
  }

  close(): void {
    this.#socket.close();
  }
}
