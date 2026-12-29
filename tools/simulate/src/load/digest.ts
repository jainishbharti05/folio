import { createHash } from 'node:crypto';
import { getBody, getTitle } from '@folio/document';
import * as Y from 'yjs';

/**
 * Equal digests mean equal pages: the content, every edit received, and every deletion. The
 * state vector alone would not do, because it says nothing about deletions.
 */
export function digest(doc: Y.Doc): string {
  return createHash('sha256')
    .update(getTitle(doc).toJSON())
    .update('\0')
    .update(getBody(doc).toJSON())
    .update('\0')
    .update(Y.encodeSnapshot(Y.snapshot(doc)))
    .digest('hex');
}
