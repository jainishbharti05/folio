import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { MalformedMessage } from './malformed-message';

/**
 * The messages of docs/sync-protocol.md. They are binary, because Yjs updates are.
 * A decoder never trusts its input: anything it can't read becomes a MalformedMessage.
 */

/**
 * Raise it when a message changes shape, here or in the page list. The server refuses versions
 * it can't talk to. Version 2 added task lists, version 3 presence.
 */
export const PROTOCOL_VERSION = 3;

const ROLES = ['viewer', 'editor', 'owner'] as const;
export type Role = (typeof ROLES)[number];

const REJECT_REASONS = ['role', 'too-large', 'invalid', 'schema'] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];

export type ClientMessage =
  | { type: 'hello'; protocolVersion: number; schemaVersion: number }
  /** `live` keeps the page open. `once` only asks for what this device is missing. */
  | { type: 'open'; pageId: string; mode: 'live' | 'once'; stateVector: Uint8Array }
  | { type: 'update'; pageId: string; seq: number; update: Uint8Array }
  | { type: 'close'; pageId: string }
  /** What this tab points at. Only for a page it has open, and never stored. */
  | { type: 'presence'; pageId: string; presence: Uint8Array };

export type ServerMessage =
  | { type: 'welcome' }
  /** The answer to `open`: what the server has, and the changes this device is missing. */
  | {
      type: 'state';
      pageId: string;
      role: Role;
      stateVector: Uint8Array;
      update: Uint8Array;
    }
  | { type: 'update'; pageId: string; update: Uint8Array }
  /** Everything this connection sent for the page, up to `seq`, is stored. */
  | { type: 'ack'; pageId: string; seq: number }
  | { type: 'reject'; pageId: string; seq: number; reason: RejectReason }
  /** This person's role on the page now. Null means they can't open it. */
  | { type: 'role'; pageId: string; role: Role | null }
  | { type: 'list-changed' }
  /** For one page, or for the whole app if `pageId` is null. */
  | { type: 'update-required'; pageId: string | null }
  /** Who else has the page open and what they point at. Only what changed since the last one. */
  | { type: 'presence'; pageId: string; presence: Uint8Array };

/** How to write and read each field. A message is its type number and then its fields. */
interface Field<Value> {
  write: (encoder: encoding.Encoder, value: Value) => void;
  read: (decoder: decoding.Decoder) => Value;
}

type Fields<Message> = {
  [Name in Exclude<keyof Message, 'type'>]: Field<Message[Name]>;
};
/** The order of the entries is the type number, so new messages go at the end. */
type Catalogue<Message extends { type: string }> = {
  [Type in Message['type']]: Fields<Extract<Message, { type: Type }>>;
};

const number: Field<number> = {
  write: encoding.writeVarUint,
  read: decoding.readVarUint,
};
const bytes: Field<Uint8Array> = {
  write: encoding.writeVarUint8Array,
  // A copy, so keeping an update doesn't keep the whole message in memory.
  read: (decoder) => decoding.readVarUint8Array(decoder).slice(),
};

const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/;
const pageId: Field<string> = {
  write: encoding.writeVarString,
  read: (decoder) => {
    const id = decoding.readVarString(decoder);
    if (!UUID.test(id)) throw new MalformedMessage('A page id is not a UUID.');
    return id;
  },
};

function choice<Value extends string>(values: readonly Value[]): Field<Value> {
  return {
    write: (encoder, value) => encoding.writeVarUint(encoder, values.indexOf(value)),
    read: (decoder) => {
      const value = values[decoding.readVarUint(decoder)];
      if (value === undefined) throw new MalformedMessage('A choice is out of range.');
      return value;
    },
  };
}

/** Null travels as an empty marker before the value. */
function nullable<Value>(field: Field<Value>): Field<Value | null> {
  return {
    write: (encoder, value) => {
      encoding.writeUint8(encoder, value === null ? 0 : 1);
      if (value !== null) field.write(encoder, value);
    },
    read: (decoder) => (decoding.readUint8(decoder) === 0 ? null : field.read(decoder)),
  };
}

const role = choice(ROLES);

const CLIENT_MESSAGES: Catalogue<ClientMessage> = {
  hello: { protocolVersion: number, schemaVersion: number },
  open: { pageId, mode: choice(['live', 'once']), stateVector: bytes },
  update: { pageId, seq: number, update: bytes },
  close: { pageId },
  presence: { pageId, presence: bytes },
};

const SERVER_MESSAGES: Catalogue<ServerMessage> = {
  welcome: {},
  state: { pageId, role, stateVector: bytes, update: bytes },
  update: { pageId, update: bytes },
  ack: { pageId, seq: number },
  reject: { pageId, seq: number, reason: choice(REJECT_REASONS) },
  role: { pageId, role: nullable(role) },
  'list-changed': {},
  'update-required': { pageId: nullable(pageId) },
  presence: { pageId, presence: bytes },
};

type AnyFields = Record<string, Field<unknown>>;

function encode(catalogue: Record<string, AnyFields>, message: { type: string }): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, Object.keys(catalogue).indexOf(message.type));
  const values = message as Record<string, unknown>;
  for (const [name, field] of Object.entries(catalogue[message.type] ?? {})) {
    field.write(encoder, values[name]);
  }
  return encoding.toUint8Array(encoder);
}

function decode(catalogue: Record<string, AnyFields>, data: Uint8Array): unknown {
  try {
    const decoder = decoding.createDecoder(data);
    const entry = Object.entries(catalogue)[decoding.readVarUint(decoder)];
    if (!entry) throw new MalformedMessage('The message type is unknown.');
    const [type, fields] = entry;
    const values = Object.entries(fields).map(([name, field]) => [name, field.read(decoder)]);
    if (decoding.hasContent(decoder)) throw new MalformedMessage('The message is too long.');
    return { type, ...Object.fromEntries(values) };
  } catch (error) {
    if (error instanceof MalformedMessage) throw error;
    throw new MalformedMessage('The message ends too early.', { cause: error });
  }
}

export function encodeClientMessage(message: ClientMessage): Uint8Array {
  return encode(CLIENT_MESSAGES as unknown as Record<string, AnyFields>, message);
}

export function decodeClientMessage(data: Uint8Array): ClientMessage {
  return decode(CLIENT_MESSAGES as unknown as Record<string, AnyFields>, data) as ClientMessage;
}

export function encodeServerMessage(message: ServerMessage): Uint8Array {
  return encode(SERVER_MESSAGES as unknown as Record<string, AnyFields>, message);
}

export function decodeServerMessage(data: Uint8Array): ServerMessage {
  return decode(SERVER_MESSAGES as unknown as Record<string, AnyFields>, data) as ServerMessage;
}
