import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import {
  addElement,
  changeElement,
  createPageState,
  DEFAULT_COVER,
  DEFAULT_STYLE,
  describeDrawing,
  drawElement,
  getDrawings,
  listElements,
  MAIN_DRAWING,
  removeElement,
  summarize,
  type DrawingElement,
} from '../src/index';

function rect(id: string, change: Partial<DrawingElement> = {}): DrawingElement {
  const box = { x: 0, y: 0, w: 100, h: 50 };
  return { id, type: 'rect', box, points: [], style: DEFAULT_STYLE, text: '', z: 'a0', ...change };
}

function twoDevices(...elements: DrawingElement[]): [Y.Doc, Y.Doc] {
  const [a, b] = [new Y.Doc(), new Y.Doc()];
  for (const element of elements) addElement(a, 'd1', element);
  sync(a, b);
  return [a, b];
}

function sync(a: Y.Doc, b: Y.Doc): void {
  const [fromA, fromB] = [Y.encodeStateAsUpdate(a), Y.encodeStateAsUpdate(b)];
  Y.applyUpdate(a, fromB);
  Y.applyUpdate(b, fromA);
}

describe('two people in one drawing', () => {
  test('the first shapes of both stay, though neither saw the other start', () => {
    const [a, b] = twoDevices();
    addElement(a, 'd1', rect('a'));
    addElement(b, 'd1', rect('b'));
    sync(a, b);
    expect(listElements(a, 'd1').map(({ id }) => id)).toEqual(['a', 'b']);
    expect(listElements(b, 'd1')).toEqual(listElements(a, 'd1'));
  });

  test('one moves a shape while the other gives it a colour, and both stay', () => {
    const [a, b] = twoDevices(rect('r'));
    const box = { x: 40, y: 0, w: 100, h: 50 };
    const style = { color: 'green', size: 'large' } as const;
    changeElement(a, 'd1', 'r', { box });
    changeElement(b, 'd1', 'r', { style });
    sync(a, b);
    expect(listElements(a, 'd1')).toEqual([rect('r', { box, style })]);
    expect(listElements(b, 'd1')).toEqual(listElements(a, 'd1'));
  });

  test('a deleted shape stays deleted while the other moves it, and undo brings it back', () => {
    const [a, b] = twoDevices(rect('r', { text: 'Visitors' }));
    const undo = new Y.UndoManager(getDrawings(a));
    removeElement(a, 'd1', 'r');
    const box = { x: 9, y: 9, w: 100, h: 50 };
    changeElement(b, 'd1', 'r', { box });
    sync(a, b);
    expect(listElements(a, 'd1')).toEqual([]);
    expect(listElements(b, 'd1')).toEqual([]);
    undo.undo();
    sync(a, b);
    expect(listElements(b, 'd1')).toMatchObject([{ id: 'r', type: 'rect', text: 'Visitors' }]);
    expect(listElements(b, 'd1')).toEqual(listElements(a, 'd1'));
  });
});

test('drawings in one note stay apart', () => {
  const doc = new Y.Doc();
  addElement(doc, 'd1', rect('r'));
  addElement(doc, 'd10', rect('s'));
  expect(listElements(doc, 'd1').map(({ id }) => id)).toEqual(['r']);
});

test('damaged elements are left out, and damaged looks fall back', () => {
  const doc = new Y.Doc();
  addElement(doc, 'd1', rect('good'));
  addElement(doc, 'd1', rect('bad'));
  getDrawings(doc).set('d1/good/style', { color: 'url(evil)', size: 'large' });
  getDrawings(doc).set('d1/bad/box', { x: Infinity, y: 0, w: 1, h: 1 });
  expect(listElements(doc, 'd1')).toEqual([
    rect('good', { style: { color: 'ink', size: 'large' } }),
  ]);
});

test('the words of a drawing page are its preview', () => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, createPageState(DEFAULT_COVER));
  addElement(doc, MAIN_DRAWING, rect('b', { text: 'New\nhost', z: 'a1' }));
  addElement(doc, MAIN_DRAWING, rect('a', { text: 'Old host' }));
  expect(summarize(doc).preview).toBe('Old host, New host');
  expect(describeDrawing(listElements(doc, MAIN_DRAWING))).toBe(
    'Drawing with 2 rectangles. It says: Old host, New host.',
  );
});

test('an arrow is drawn inside its box, from its start to its end', () => {
  const box = { x: 10, y: 20, w: 100, h: 0 };
  const [shape] = drawElement(rect('a', { type: 'arrow', box, points: [1, 0, 0, 0] }));
  expect(shape).toMatchObject({ type: 'line', d: expect.stringMatching(/^M110 20L10 20M/) });
});
