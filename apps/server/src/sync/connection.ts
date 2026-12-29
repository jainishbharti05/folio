import type { StoredDocument } from '@folio/db';
import {
  decodeClientMessage,
  LIMITS,
  MalformedMessage,
  PROTOCOL_VERSION,
  type ClientMessage,
  type Person,
  type Role,
  type ServerMessage,
} from '@folio/protocol';
import * as Y from 'yjs';
import type { Room } from './room';
import type { RoomMember } from './room-member';
import type { Rooms } from './rooms';

/** Codes from the WebSocket standard. The app reconnects after each of them. */
export const CLOSE = {
  goingAway: 1001,
  notUnderstood: 1003,
  notAllowed: 1008,
  serverProblem: 1011,
} as const;

/** The part of a WebSocket that a connection uses. */
export interface Channel {
  send: (message: ServerMessage) => void;
  close: (code: number, reason: string) => void;
}

export interface ConnectionServices {
  rooms: Rooms;
  loadDocument: (pageId: string) => Promise<StoredDocument | null>;
  getRole: (pageId: string, userId: string) => Promise<Role | null>;
  getRoles: (pageIds: string[], userId: string) => Promise<Map<string, Role>>;
  onError: (error: unknown) => void;
}

interface OpenPage {
  room: Room;
  role: Role;
}

type Message<Type extends ClientMessage['type']> = Extract<ClientMessage, { type: Type }>;

/** One browser tab. Handles its messages in order and checks its role on every edit. */
export class Connection implements RoomMember {
  readonly person: Person;
  readonly #channel: Channel;
  readonly #services: ConnectionServices;
  readonly #pages = new Map<string, OpenPage>();
  /** Zero until the app has said hello. */
  #schemaVersion = 0;
  #work: Promise<void> = Promise.resolve();
  #closed = false;
  #second = 0;
  #messagesThisSecond = 0;

  constructor(person: Person, channel: Channel, services: ConnectionServices) {
    this.person = person;
    this.#channel = channel;
    this.#services = services;
  }

  get userId(): string {
    return this.person.id;
  }

  get schemaVersion(): number {
    return this.#schemaVersion;
  }

  receive(data: Uint8Array): void {
    if (this.#isTooFast()) {
      this.#end(CLOSE.notAllowed, 'Too many messages');
      return;
    }
    this.#work = this.#work.then(async () => {
      if (this.#closed) return;
      try {
        await this.#handle(decodeClientMessage(data));
      } catch (error) {
        if (error instanceof MalformedMessage) {
          this.#end(CLOSE.notUnderstood, error.message);
          return;
        }
        this.#services.onError(error);
        this.#end(CLOSE.serverProblem, 'Something went wrong');
      }
    });
  }

  send(message: ServerMessage): void {
    if (!this.#closed) this.#channel.send(message);
  }

  reconnect(): void {
    this.#end(CLOSE.serverProblem, 'An edit was not stored');
  }

  leftBehind(pageId: string): void {
    this.#leave(pageId);
    this.send({ type: 'update-required', pageId });
  }

  /** Reads the roles again, after a change or in case news of one was lost. */
  async refreshRoles(): Promise<void> {
    if (this.#pages.size === 0) return;
    const roles = await this.#services.getRoles([...this.#pages.keys()], this.userId);
    for (const [pageId, page] of this.#pages) {
      const role = roles.get(pageId) ?? null;
      if (role === page.role) continue;
      if (role) page.role = role;
      else this.#leave(pageId);
      this.send({ type: 'role', pageId, role });
    }
  }

  /** Call it when the socket is gone. */
  dispose(): void {
    this.#closed = true;
    for (const pageId of [...this.#pages.keys()]) this.#leave(pageId);
  }

  async #handle(message: ClientMessage): Promise<void> {
    if (message.type === 'hello') {
      this.#greet(message);
      return;
    }
    if (this.#schemaVersion === 0) throw new MalformedMessage('The first message must be hello.');
    switch (message.type) {
      case 'open':
        return message.mode === 'live' ? this.#openLive(message) : this.#openOnce(message);
      case 'update':
        this.#edit(message);
        return;
      case 'close':
        this.#leave(message.pageId);
        return;
      case 'presence':
        this.#pages.get(message.pageId)?.room.show(this, this.person, message.presence);
    }
  }

  #greet({ protocolVersion, schemaVersion }: Message<'hello'>): void {
    if (protocolVersion !== PROTOCOL_VERSION) {
      this.send({ type: 'update-required', pageId: null });
      this.#end(CLOSE.notAllowed, 'This version of the app is too old');
      return;
    }
    if (schemaVersion < 1) throw new MalformedMessage('The schema version is missing.');
    this.#schemaVersion = schemaVersion;
    this.send({ type: 'welcome' });
  }

  async #openLive({ pageId, stateVector }: Message<'open'>): Promise<void> {
    this.#leave(pageId);
    const { rooms, getRole } = this.#services;
    const room = await rooms.open(pageId);
    // Asked after loading, so the answer is as fresh as it can be when the page is shown.
    const role = room && (await getRole(pageId, this.userId));
    if (!room || !role) {
      this.send({ type: 'role', pageId, role: null });
      return;
    }
    if (room.schemaVersion > this.#schemaVersion) {
      this.send({ type: 'update-required', pageId });
      return;
    }
    if (this.#closed) return;
    const state = room.join(this, readStateVector(stateVector));
    this.#pages.set(pageId, { room, role });
    this.send({ type: 'state', pageId, role, ...state });
  }

  /** Answers from Postgres, so catching up on many pages doesn't bring them all into memory. */
  async #openOnce({ pageId, stateVector }: Message<'open'>): Promise<void> {
    const role = await this.#services.getRole(pageId, this.userId);
    const stored = role && (await this.#services.loadDocument(pageId));
    if (!stored) {
      this.send({ type: 'role', pageId, role: null });
      return;
    }
    if (stored.schemaVersion > this.#schemaVersion) {
      this.send({ type: 'update-required', pageId });
      return;
    }
    const known = readStateVector(stateVector);
    const doc = new Y.Doc();
    for (const update of stored.updates) Y.applyUpdate(doc, update);
    this.send({
      type: 'state',
      pageId,
      role,
      stateVector: Y.encodeStateVector(doc),
      update: Y.encodeStateAsUpdate(doc, known.length > 0 ? known : undefined),
    });
    doc.destroy();
  }

  #edit({ pageId, seq, update }: Message<'update'>): void {
    const page = this.#pages.get(pageId);
    const reason =
      !page || page.role === 'viewer'
        ? 'role'
        : update.length > LIMITS.updateBytes
          ? 'too-large'
          : page.room.submit({ member: this, authorId: this.userId, seq, update });
    if (reason) this.send({ type: 'reject', pageId, seq, reason });
  }

  #leave(pageId: string): void {
    const page = this.#pages.get(pageId);
    if (!page) return;
    this.#pages.delete(pageId);
    this.#services.rooms.leave(page.room, this);
  }

  #end(code: number, reason: string): void {
    if (this.#closed) return;
    this.dispose();
    this.#channel.close(code, reason);
  }

  #isTooFast(): boolean {
    const second = Math.floor(performance.now() / 1_000);
    if (second !== this.#second) {
      this.#second = second;
      this.#messagesThisSecond = 0;
    }
    this.#messagesThisSecond += 1;
    return this.#messagesThisSecond > LIMITS.messagesPerSecond;
  }
}

function readStateVector(data: Uint8Array): Uint8Array {
  if (data.length === 0) return data;
  try {
    Y.decodeStateVector(data);
    return data;
  } catch (error) {
    throw new MalformedMessage('The state vector is not readable.', { cause: error });
  }
}
