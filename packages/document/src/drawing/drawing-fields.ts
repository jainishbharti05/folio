import * as Y from 'yjs';
import { byStacking, parseElement, type DrawingElement, type ElementFields } from './element';

const DRAWINGS = 'drawings';
const FIELDS: readonly (keyof ElementFields)[] = ['type', 'box', 'points', 'style', 'text', 'z'];

/** The only drawing of a page that is a drawing. */
export const MAIN_DRAWING = 'main';

/**
 * One flat map for all drawings of a page, with keys such as `<drawingId>/<elementId>/box`, for
 * the same reason as the tasks: with a map per drawing, two devices that both create it would
 * lose what one of them drew.
 */
export function getDrawings(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(DRAWINGS);
}

/** Which element a key belongs to. Null if it is part of another drawing. */
export function elementIdOf(drawingId: string, key: string): string | null {
  if (!key.startsWith(`${drawingId}/`)) return null;
  const end = key.lastIndexOf('/');
  return end > drawingId.length ? key.slice(drawingId.length + 1, end) : null;
}

export function readElement(
  doc: Y.Doc,
  drawingId: string,
  elementId: string,
): DrawingElement | null {
  const drawings = getDrawings(doc);
  const fields = FIELDS.map((name) => [name, drawings.get(`${drawingId}/${elementId}/${name}`)]);
  return parseElement(elementId, Object.fromEntries(fields));
}

/** From back to front. */
export function listElements(doc: Y.Doc, drawingId: string): DrawingElement[] {
  const ids = new Set<string>();
  for (const key of getDrawings(doc).keys()) {
    const id = elementIdOf(drawingId, key);
    if (id) ids.add(id);
  }
  return Array.from(ids, (id) => readElement(doc, drawingId, id))
    .filter((element) => element !== null)
    .sort(byStacking);
}

export function addElement(doc: Y.Doc, drawingId: string, { id, ...fields }: DrawingElement): void {
  setFields(doc, drawingId, id, fields);
}

/** Does nothing if the element is gone. */
export function changeElement(
  doc: Y.Doc,
  drawingId: string,
  elementId: string,
  change: Partial<ElementFields>,
): void {
  if (getDrawings(doc).has(`${drawingId}/${elementId}/type`)) {
    setFields(doc, drawingId, elementId, change);
  }
}

/** If someone moves it at the same time, its new place stays behind, which is not an element. */
export function removeElement(doc: Y.Doc, drawingId: string, elementId: string): void {
  const drawings = getDrawings(doc);
  doc.transact(() => {
    for (const name of FIELDS) drawings.delete(`${drawingId}/${elementId}/${name}`);
  });
}

function setFields(
  doc: Y.Doc,
  drawingId: string,
  elementId: string,
  fields: Partial<ElementFields>,
): void {
  const drawings = getDrawings(doc);
  doc.transact(() => {
    for (const [name, value] of Object.entries(fields)) {
      drawings.set(`${drawingId}/${elementId}/${name}`, value);
    }
  });
}
