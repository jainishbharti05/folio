import * as Y from 'yjs';
import { drawingWords } from './drawing/describe';
import { listElements, MAIN_DRAWING } from './drawing/drawing-fields';
import { IMAGE_BLOCK } from './images/image-block';
import type { Cover } from './look/cover/cover';
import { changeLook, readLook } from './look/note-look';
import { plainText } from './plain-text';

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
    preview: readPreview(getBody(doc)) || drawingText(doc).slice(0, PREVIEW_LENGTH).trimEnd(),
    cover: readLook(doc).cover,
  };
}

/** The title and one line per block, for copying a note as text. */
export function getPlainText(doc: Y.Doc): string {
  const lines = [...textLines(getBody(doc))];
  const drawing = drawingText(doc);
  return [getTitle(doc).toJSON(), ...lines, ...(drawing ? [drawing] : [])].join('\n');
}

/** What is written in a page that is a drawing. Drawings in notes are not counted. */
function drawingText(doc: Y.Doc): string {
  return drawingWords(listElements(doc, MAIN_DRAWING));
}

/** An image stands for its caption, or for what it shows. */
function* textLines(body: Y.XmlFragment): Generator<string> {
  for (const node of body.createTreeWalker(() => true)) {
    if (node instanceof Y.XmlText) yield plainText(node);
    else if (node instanceof Y.XmlElement && node.nodeName === IMAGE_BLOCK) {
      const words = [node.getAttribute('caption'), node.getAttribute('alt')];
      yield words.find((text) => text) ?? '';
    }
  }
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
