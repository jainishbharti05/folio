import * as Y from 'yjs';

/** `toString()` would include formatting as tags, so this reads the text itself. */
export function plainText(text: Y.XmlText): string {
  const runs = text.toDelta() as { insert: unknown }[];
  return runs.map((run) => (typeof run.insert === 'string' ? run.insert : ' ')).join('');
}
