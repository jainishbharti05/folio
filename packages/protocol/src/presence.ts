import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { z } from 'zod';
import { MalformedMessage } from './malformed-message';

/**
 * Who has a page open, and what they point at. The bytes are those of `y-protocols/awareness`,
 * which the app uses to keep track of the others.
 */

const yjsIdSchema = z.object({ client: z.int().nonnegative(), clock: z.int().nonnegative() });
/** A place in the text that stays right while others type. Yjs calls it a relative position. */
const textPositionSchema = z.object({
  type: yjsIdSchema.nullish(),
  tname: z.string().max(100).nullish(),
  item: yjsIdSchema.nullish(),
  assoc: z.int().optional(),
});

/** What a device may say about itself. Anything else in its message is left out. */
export const pointingSchema = z.object({
  /** The cursor or selection in the text, while the text has the focus. */
  cursor: z.object({ anchor: textPositionSchema, head: textPositionSchema }).nullish(),
  /** The mouse in a drawing, and what is being drawn or moved right now. */
  drawing: z
    .object({
      id: z.string().max(100),
      at: z.object({ x: z.number(), y: z.number() }).nullish(),
      /** Elements, or the fields that change. Whoever shows them checks them. */
      changes: z.array(z.record(z.string(), z.unknown())).max(200).optional(),
    })
    .nullish(),
});
export type Pointing = z.infer<typeof pointingSchema>;

/** The server adds it, so nobody can pose as someone else. */
export const personSchema = z.object({ id: z.string(), name: z.string() });
export type Person = z.infer<typeof personSchema>;

export interface PresenceEntry {
  /** The id of the open document in Yjs. Each tab has its own. */
  clientId: number;
  /** Rises with every change, so an older message can't undo a newer one. */
  clock: number;
  /** Null when the tab is gone. */
  state: unknown;
}

export function encodePresence(entries: readonly PresenceEntry[]): Uint8Array {
  const encoder = encoding.createEncoder();
  encoding.writeVarUint(encoder, entries.length);
  for (const { clientId, clock, state } of entries) {
    encoding.writeVarUint(encoder, clientId);
    encoding.writeVarUint(encoder, clock);
    encoding.writeVarString(encoder, JSON.stringify(state));
  }
  return encoding.toUint8Array(encoder);
}

export function decodePresence(data: Uint8Array): PresenceEntry[] {
  try {
    const decoder = decoding.createDecoder(data);
    const entries: PresenceEntry[] = [];
    for (let left = decoding.readVarUint(decoder); left > 0; left -= 1) {
      entries.push({
        clientId: decoding.readVarUint(decoder),
        clock: decoding.readVarUint(decoder),
        state: JSON.parse(decoding.readVarString(decoder)) as unknown,
      });
    }
    return entries;
  } catch (error) {
    throw new MalformedMessage('The presence is not readable.', { cause: error });
  }
}
