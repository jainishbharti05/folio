import {
  decodeServerMessage,
  encodeClientMessage,
  PROTOCOL_VERSION,
  SYNC_PATH,
  type ClientMessage,
} from '@folio/protocol';
import { getBody, SCHEMA_VERSION } from '@folio/document';
import { WebSocket } from 'ws';
import * as Y from 'yjs';

/**
 * Sends an edit without the app, as someone who gets around its read-only screen would. It shows
 * that the server decides, not the app.
 */
const [address = '', key = 'ben'] = process.argv.slice(2);
const pageId = /[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}/.exec(address)?.[0];
if (!pageId) {
  console.error('Usage: pnpm force-edit <address of the note> [asha or ben]');
  process.exit(1);
}
const { origin } = new URL(address);

const response = await fetch(`${origin}/api/development/sign-in`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin },
  body: JSON.stringify({ key, password: process.env['DEV_SIGN_IN_PASSWORD'] ?? '' }),
});
if (!response.ok) throw new Error(`Signing in as ${key} was refused.`);
const cookie = response.headers
  .getSetCookie()
  .map((value) => value.split(';')[0])
  .join('; ');

const socket = new WebSocket(`${origin.replace(/^http/, 'ws')}${SYNC_PATH}`, {
  origin,
  headers: { cookie },
});
socket.binaryType = 'nodebuffer';
const send = (message: ClientMessage) => socket.send(encodeClientMessage(message));
const finish = (result: string) => {
  console.log(result);
  socket.close();
};

socket.on('open', () =>
  send({ type: 'hello', protocolVersion: PROTOCOL_VERSION, schemaVersion: SCHEMA_VERSION }),
);
socket.on('message', (data: Buffer) => {
  const message = decodeServerMessage(new Uint8Array(data));
  switch (message.type) {
    case 'welcome':
      send({ type: 'open', pageId, mode: 'live', stateVector: Y.encodeStateVector(new Y.Doc()) });
      return;
    case 'state':
      console.log(`The server says that ${key} is ${message.role} of this note.`);
      send({ type: 'update', pageId, seq: 1, update: addParagraph(message.update) });
      return;
    case 'role':
      if (message.role === null) finish(`${key} can't open this note.`);
      return;
    case 'reject':
      finish(`Refused, because of: ${message.reason}. The note did not change.`);
      return;
    case 'ack':
      finish('Accepted. The note has a new first paragraph.');
  }
});

/** Only the new paragraph, as an update on top of the note as it is. */
function addParagraph(current: Uint8Array): Uint8Array {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, current);
  const before = Y.encodeStateVector(doc);
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText('This was sent without the app.')]);
  getBody(doc).insert(0, [paragraph]);
  return Y.encodeStateAsUpdate(doc, before);
}
