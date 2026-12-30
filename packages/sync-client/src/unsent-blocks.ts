import { getBody } from '@folio/document';
import * as Y from 'yjs';
import { readUnsent } from './document-rows';
import type { LocalStore } from './local-store';

interface Range {
  from: number;
  to: number;
}

/** Everything an update adds or deletes, as ranges of clock values per Yjs client. */
type Touched = Map<number, Range[]>;

/**
 * The positions, among the blocks at the top level of the note, of those with edits that are
 * only on this device. A block that was deleted has no position, so it isn't in here.
 */
export async function findUnsentBlocks(
  store: LocalStore,
  pageId: string,
  doc: Y.Doc,
): Promise<number[]> {
  const unsent = await readUnsent(store, pageId);
  return unsent ? findTouchedBlocks(getBody(doc), unsent.update) : [];
}

function readTouched(update: Uint8Array): Touched {
  const { structs, ds } = Y.decodeUpdate(update);
  const touched: Touched = new Map();
  const add = (client: number, clock: number, length: number) => {
    const ranges = touched.get(client) ?? [];
    touched.set(client, ranges);
    const last = ranges.at(-1);
    if (last?.to === clock) last.to += length;
    else ranges.push({ from: clock, to: clock + length });
  };
  for (const struct of structs) {
    if (!(struct instanceof Y.Skip)) add(struct.id.client, struct.id.clock, struct.length);
  }
  for (const [client, deletions] of ds.clients) {
    for (const { clock, len } of deletions) add(client, clock, len);
  }
  return touched;
}

/** The positions of the blocks that an update of this document added or changed. */
export function findTouchedBlocks(body: Y.XmlFragment, update: Uint8Array): number[] {
  const touched = readTouched(update);
  const blocks: number[] = [];
  let position = 0;
  for (let item = body._start; item; item = item.right) {
    if (item.deleted) continue;
    if (isTouched(item, touched)) blocks.push(position);
    position += 1;
  }
  return blocks;
}

function isTouched(item: Y.Item, touched: Touched): boolean {
  const { client, clock } = item.id;
  const isOwn = touched
    .get(client)
    ?.some(({ from, to }) => from < clock + item.length && clock < to);
  if (isOwn) return true;
  if (!(item.content instanceof Y.ContentType)) return false;

  const { type } = item.content;
  for (let child = type._start; child; child = child.right) {
    if (isTouched(child, touched)) return true;
  }
  return [...type._map.values()].some((attribute) => isTouched(attribute, touched));
}
