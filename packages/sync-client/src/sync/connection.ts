import { SCHEMA_VERSION } from '@folio/document';
import {
  decodeServerMessage,
  encodeClientMessage,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from '@folio/protocol';

export interface ConnectionHandlers {
  /** The server said welcome. */
  onReady: () => void;
  onMessage: (message: ServerMessage) => void;
  /** Called once, also if the connection never opened. */
  onClose: () => void;
}

/** One WebSocket, from hello to close. Knows how messages travel but not what they mean. */
export class Connection {
  readonly #socket: WebSocket;
  readonly #handlers: ConnectionHandlers;
  #closed = false;

  constructor(socket: WebSocket, handlers: ConnectionHandlers) {
    this.#socket = socket;
    this.#handlers = handlers;
    socket.binaryType = 'arraybuffer';
    socket.addEventListener('open', () => {
      const versions = { protocolVersion: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION };
      this.send({ type: 'hello', ...versions });
    });
    socket.addEventListener('message', ({ data }) => this.#receive(data as ArrayBuffer));
    socket.addEventListener('close', () => this.close());
    socket.addEventListener('error', () => this.close());
  }

  send(message: ClientMessage): void {
    if (this.#closed) return;
    this.#socket.send(encodeClientMessage(message) as Uint8Array<ArrayBuffer>);
  }

  /** Doesn't wait for the server to agree, which on a dead network takes minutes. */
  close(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#socket.close();
    this.#handlers.onClose();
  }

  #receive(data: ArrayBuffer): void {
    if (this.#closed) return;
    const message = decodeServerMessage(new Uint8Array(data));
    if (message.type === 'welcome') this.#handlers.onReady();
    else this.#handlers.onMessage(message);
  }
}
