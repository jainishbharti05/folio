import * as Y from 'yjs';
import { loadUpdates } from './load-updates';

export class MergeChangedDocument extends Error {
  override name = 'MergeChangedDocument';
}

/** One update with the same content. Yjs drops the text of deleted parts on the way. */
export function mergeDocument(updates: Uint8Array[]): Uint8Array {
  const doc = loadUpdates(updates);
  const merged = Y.encodeStateAsUpdate(doc);
  const copy = loadUpdates([merged]);
  // The originals are deleted next, so this looks before trusting the result.
  const isEqual =
    Y.equalSnapshots(Y.snapshot(doc), Y.snapshot(copy)) && haveEqualContent(doc, copy);
  doc.destroy();
  copy.destroy();
  if (!isEqual) throw new MergeChangedDocument('The merged page differs from the stored one.');
  return merged;
}

function haveEqualContent(a: Y.Doc, b: Y.Doc): boolean {
  return Buffer.compare(Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b)) === 0;
}
