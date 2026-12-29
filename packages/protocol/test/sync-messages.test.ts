import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  decodeClientMessage,
  decodeServerMessage,
  encodeClientMessage,
  encodeServerMessage,
  MalformedMessage,
  type ClientMessage,
  type ServerMessage,
} from '../src/index';

const pageId = '3f0c1f6e-3c1e-4b7a-9d3a-0a2c5b1f7e10';
const data = Uint8Array.from([0, 1, 255]);

const CLIENT: ClientMessage[] = [
  { type: 'hello', protocolVersion: 1, schemaVersion: 2 },
  { type: 'open', pageId, mode: 'live', stateVector: data },
  { type: 'open', pageId, mode: 'once', stateVector: new Uint8Array() },
  { type: 'update', pageId, seq: 70_000, update: data },
  { type: 'close', pageId },
  { type: 'presence', pageId, presence: data },
];

const SERVER: ServerMessage[] = [
  { type: 'welcome' },
  { type: 'state', pageId, role: 'viewer', stateVector: data, update: data },
  { type: 'update', pageId, update: data },
  { type: 'ack', pageId, seq: 3 },
  { type: 'reject', pageId, seq: 3, reason: 'schema' },
  { type: 'role', pageId, role: null },
  { type: 'role', pageId, role: 'editor' },
  { type: 'list-changed' },
  { type: 'update-required', pageId: null },
  { type: 'update-required', pageId },
  { type: 'presence', pageId, presence: data },
];

test.each(CLIENT)('client message $type survives the trip', (message) => {
  expect(decodeClientMessage(encodeClientMessage(message))).toEqual(message);
});

test.each(SERVER)('server message $type survives the trip', (message) => {
  expect(decodeServerMessage(encodeServerMessage(message))).toEqual(message);
});

describe('messages that make no sense', () => {
  test('every shortened or lengthened message is refused', () => {
    for (const message of CLIENT) {
      const whole = encodeClientMessage(message);
      for (let length = 0; length < whole.length; length += 1) {
        expect(() => decodeClientMessage(whole.slice(0, length))).toThrow(MalformedMessage);
      }
      expect(() => decodeClientMessage(Uint8Array.from([...whole, 0]))).toThrow(MalformedMessage);
    }
  });

  test('random bytes give a message or a MalformedMessage, nothing else', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 80 }), (random) => {
        try {
          decodeClientMessage(random);
        } catch (error) {
          expect(error).toBeInstanceOf(MalformedMessage);
        }
      }),
    );
  });
});
