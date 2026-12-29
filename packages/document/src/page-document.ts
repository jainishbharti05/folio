import * as Y from 'yjs';
import type { Cover } from './look/cover/cover';
import { changeLook, readLook } from './look/note-look';

/** Names of the shared types inside every page. Changing one breaks stored pages. */
const TITLE = 'title';
const BODY = 'body';

const PREVIEW_LENGTH = 160;

export function getTitle(doc: Y.Doc): Y.Text {
  return doc.getText(TITLE);
}

export function getBody(doc: Y.Doc): Y.XmlFragment {
  return doc.getXmlFragment(BODY);
}

/**
 * The first state of a new page. The empty paragraph matters: without it, undoing the very
 * first edit leaves no blocks at all, which the editor treats as content it cannot read.
 */
export function createPageState(cover: Cover): Uint8Array {
  const doc = new Y.Doc();
  changeLook(doc, { cover });
  getBody(doc).insert(0, [new Y.XmlElement('paragraph')]);
  const state = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return state;
}

/** What page lists show without opening the document. */
export interface PageSummary {
  title: string;
  preview: string;
  cover: Cover;
}

export function summarize(doc: Y.Doc): PageSummary {
  return {
    title: getTitle(doc).toJSON().trim(),
    preview: readPreview(getBody(doc)),
    cover: readLook(doc).cover,
  };
}

/** The title and one line per block, for copying a note as text. */
export function getPlainText(doc: Y.Doc): string {
  const lines = [...textNodes(getBody(doc))].map(plainText);
  return [getTitle(doc).toJSON(), ...lines].join('\n');
}

function* textNodes(body: Y.XmlFragment): Generator<Y.XmlText> {
  for (const node of body.createTreeWalker(() => true)) {
    if (node instanceof Y.XmlText) yield node;
  }
}

function readPreview(body: Y.XmlFragment): string {
  let preview = '';
  for (const node of textNodes(body)) {
    preview = `${preview} ${plainText(node)}`.replace(/\s+/g, ' ').trimStart();
    if (preview.length >= PREVIEW_LENGTH) break;
  }
  return preview.slice(0, PREVIEW_LENGTH).trimEnd();
}

/** `toString()` would include formatting as tags, so this reads the text itself. */
function plainText(text: Y.XmlText): string {
  const runs = text.toDelta() as { insert: unknown }[];
  return runs.map((run) => (typeof run.insert === 'string' ? run.insert : ' ')).join('');
}
