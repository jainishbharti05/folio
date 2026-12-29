import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';

/** What servers that have the same page open tell each other. */
export type RoomNews =
  /** Edits that are stored, with the ids of their rows. */
  | { type: 'update'; rowIds: string[]; schemaVersion: number; update: Uint8Array }
  | { type: 'presence'; presence: Uint8Array }
  /** A server that has just opened the page asks who is there. */
  | { type: 'who' };

const [UPDATE, PRESENCE, WHO] = [0, 1, 2];

export function encodeRoomNews(news: RoomNews): Uint8Array {
  const encoder = encoding.createEncoder();
  switch (news.type) {
    case 'update':
      encoding.writeVarUint(encoder, UPDATE);
      encoding.writeVarString(encoder, news.rowIds.join());
      encoding.writeVarUint(encoder, news.schemaVersion);
      encoding.writeVarUint8Array(encoder, news.update);
      break;
    case 'presence':
      encoding.writeVarUint(encoder, PRESENCE);
      encoding.writeVarUint8Array(encoder, news.presence);
      break;
    case 'who':
      encoding.writeVarUint(encoder, WHO);
  }
  return encoding.toUint8Array(encoder);
}

/** Null for news that only a newer version of the server understands. */
export function decodeRoomNews(data: Uint8Array): RoomNews | null {
  const decoder = decoding.createDecoder(data);
  switch (decoding.readVarUint(decoder)) {
    case UPDATE:
      return {
        type: 'update',
        rowIds: decoding.readVarString(decoder).split(','),
        schemaVersion: decoding.readVarUint(decoder),
        update: decoding.readVarUint8Array(decoder),
      };
    case PRESENCE:
      return { type: 'presence', presence: decoding.readVarUint8Array(decoder) };
    case WHO:
      return { type: 'who' };
    default:
      return null;
  }
}
