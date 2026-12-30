import {
  addElement,
  DEFAULT_STYLE,
  listElements,
  removeElement,
  type DrawingElement,
} from '@folio/document';
import { beforeEach, describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import { DrawingEditor } from '../src/drawing/drawing-editor';
import { pressKey } from '../src/drawing/keys';
import { StoredDrawing } from '../src/drawing/stored-drawing';

const MOUSE = { shift: false, touch: false, pan: false };
const FINGER = { ...MOUSE, touch: true };

let doc: Y.Doc;
let editor: DrawingEditor;

beforeEach(() => {
  doc = new Y.Doc();
  let id = 0;
  editor = new DrawingEditor(new StoredDrawing(doc, 'd1'), {
    newId: () => `new-${(id += 1)}`,
    measure: (text, fontSize) => ({ w: text.length * 10, h: fontSize }),
  });
  editor.setScreen({ w: 800, h: 600 });
});

function put(id: string, x: number, change: Partial<DrawingElement> = {}): void {
  const element = {
    type: 'rect',
    points: [],
    style: DEFAULT_STYLE,
    text: '',
    z: `a${id}`,
  } as const;
  addElement(doc, 'd1', { id, ...element, box: { x, y: 0, w: 100, h: 100 }, ...change });
}

function drag(from: [number, number], to: [number, number], press = MOUSE): void {
  editor.press({ x: from[0], y: from[1] }, press);
  editor.moveTo({ x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2 }, press.shift);
  editor.moveTo({ x: to[0], y: to[1] }, press.shift);
  editor.release({ x: to[0], y: to[1] });
}

function key(name: string, modifiers: { ctrlKey?: boolean; shiftKey?: boolean } = {}): boolean {
  const none = { shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
  return pressKey(editor, { key: name, ...none, ...modifiers });
}

const stored = () => listElements(doc, 'd1');
const boxes = () =>
  Object.fromEntries(stored().map(({ id, box }) => [id, [box.x, box.y, box.w, box.h]]));
const selection = () => [...editor.getState().selection];

describe('drawing', () => {
  test('a rectangle is stored once, when the mouse lets go, and is selected', () => {
    let updates = 0;
    doc.on('update', () => (updates += 1));
    key('r');
    drag([10, 10], [110, 60]);
    expect(boxes()).toEqual({ 'new-1': [10, 10, 100, 50] });
    expect(updates).toBe(1);
    expect(editor.getState().tool).toBe('select');
    expect(selection()).toEqual(['new-1']);
  });

  test('a click makes a rectangle of a usual size, and no arrow', () => {
    key('r');
    drag([200, 200], [201, 200]);
    expect(boxes()).toEqual({ 'new-1': [120, 160, 160, 80] });
    key('a');
    drag([400, 400], [401, 400]);
    expect(stored()).toHaveLength(1);
  });

  test('a freehand line loses the points that nobody would miss', () => {
    key('p');
    editor.press({ x: 0, y: 0 }, MOUSE);
    for (let x = 1; x <= 100; x += 1) editor.moveTo({ x, y: 0 }, false);
    for (let y = 1; y <= 100; y += 1) editor.moveTo({ x: 100, y }, false);
    editor.release({ x: 100, y: 100 });
    expect(stored()[0]?.points).toEqual([0, 0, 1, 0, 1, 1]);
    expect(editor.getState().tool).toBe('path');
  });

  test('Escape during a gesture stores nothing', () => {
    key('r');
    editor.press({ x: 0, y: 0 }, MOUSE);
    editor.moveTo({ x: 90, y: 90 }, false);
    key('Escape');
    editor.release({ x: 90, y: 90 });
    expect(stored()).toEqual([]);
  });

  test('without a mouse: a rectangle in the middle, with text, moved with the arrows', () => {
    key('r');
    key('Enter');
    key('Enter');
    editor.write('Old');
    editor.write('Old host');
    editor.stopWriting();
    key('ArrowRight', { shiftKey: true });
    expect(stored()).toMatchObject([{ text: 'Old host', box: { x: 340, y: 260 } }]);
  });
});

describe('text', () => {
  test('is as large as its words, and all of it is one step to undo', () => {
    key('t');
    drag([50, 50], [50, 50]);
    editor.write('H');
    editor.write('Hi');
    expect(stored()).toMatchObject([{ type: 'text', text: 'Hi', box: { x: 50, w: 20 } }]);
    editor.undo();
    expect(stored()).toEqual([]);
    editor.redo();
    expect(stored()).toMatchObject([{ text: 'Hi' }]);
  });

  test('without words leaves nothing behind', () => {
    key('t');
    drag([50, 50], [50, 50]);
    editor.stopWriting();
    editor.writeAt({ x: 50, y: 50 });
    editor.write('H');
    editor.write('');
    editor.stopWriting();
    expect(stored()).toEqual([]);
  });
});

describe('selecting', () => {
  beforeEach(() => {
    put('1', 0);
    put('2', 200);
    put('3', 400);
  });

  test('dragging moves what is under the mouse, or everything that is selected', () => {
    drag([50, 50], [60, 70]);
    expect(boxes()['1']).toEqual([10, 20, 100, 100]);
    key('a', { ctrlKey: true });
    drag([250, 50], [240, 50]);
    expect(boxes()).toEqual({
      1: [0, 20, 100, 100],
      2: [190, 0, 100, 100],
      3: [390, 0, 100, 100],
    });
  });

  test('an area selects what it touches, and Shift adds to it', () => {
    drag([150, 150], [250, 50]);
    expect(selection()).toEqual(['2']);
    editor.press({ x: 50, y: 50 }, { ...MOUSE, shift: true });
    editor.release({ x: 50, y: 50 });
    expect(selection()).toEqual(['2', '1']);
  });

  test('a finger on an empty place moves the canvas', () => {
    drag([150, 300], [100, 250], FINGER);
    expect(editor.getState().camera).toEqual({ x: 50, y: 50, zoom: 1 });
    expect(selection()).toEqual([]);
  });

  test('resizing two together keeps their places in between', () => {
    editor.select(['1', '2']);
    drag([305, 105], [605, 105]);
    expect(boxes()).toMatchObject({ 1: [0, 0, 200, 100], 2: [400, 0, 200, 100] });
  });

  test('Tab goes from back to front and then on to the tools', () => {
    expect(key('Tab')).toBe(true);
    expect(selection()).toEqual(['1']);
    key('Tab');
    key('Tab');
    expect(selection()).toEqual(['3']);
    expect(key('Tab')).toBe(false);
    key('Tab', { shiftKey: true });
    expect(selection()).toEqual(['2']);
  });

  test('order, copies and deleting, each undone in one step', () => {
    editor.select(['1', '2']);
    key(']');
    expect(stored().map(({ id }) => id)).toEqual(['3', '1', '2']);
    key('[');
    expect(stored().map(({ id }) => id)).toEqual(['1', '2', '3']);
    key('d', { ctrlKey: true });
    expect(selection()).toEqual(['new-1', 'new-2']);
    expect(boxes()['new-2']).toEqual([216, 16, 100, 100]);
    key('Delete');
    expect(stored()).toHaveLength(3);
    editor.undo();
    expect(stored()).toHaveLength(5);
    editor.undo();
    expect(stored()).toHaveLength(3);
  });

  test('the eraser takes everything on its way in one step', () => {
    key('e');
    drag([-20, 50], [320, 50]);
    expect(stored().map(({ id }) => id)).toEqual(['3']);
    editor.undo();
    expect(stored()).toHaveLength(3);
  });

  test('a new look is for the selected elements and for the next one', () => {
    editor.select(['1']);
    editor.changeStyle({ color: 'green' });
    expect(stored()[0]?.style).toEqual({ color: 'green', size: 'medium' });
    expect(stored()[1]?.style.color).toBe('ink');
    key('r');
    drag([10, 300], [110, 400]);
    expect(stored().at(-1)?.style.color).toBe('green');
  });
});

describe('with someone else', () => {
  beforeEach(() => put('1', 0));

  test('undo leaves their work alone', () => {
    drag([50, 50], [60, 50]);
    put('2', 200);
    editor.undo();
    expect(boxes()).toEqual({ 1: [0, 0, 100, 100], 2: [200, 0, 100, 100] });
  });

  test('what they delete during a drag stays deleted', async () => {
    editor.press({ x: 50, y: 50 }, MOUSE);
    editor.moveTo({ x: 90, y: 50 }, false);
    removeElement(doc, 'd1', '1');
    editor.release({ x: 90, y: 50 });
    expect(stored()).toEqual([]);
    await Promise.resolve();
    expect(selection()).toEqual([]);
  });
});

test('a read-only drawing can be looked at, and nothing changes it', () => {
  put('1', 0);
  const reader = new DrawingEditor(new StoredDrawing(doc, 'd1'), {
    newId: () => 'never',
    measure: () => ({ w: 0, h: 0 }),
    isReadOnly: true,
  });
  reader.setScreen({ w: 800, h: 600 });
  const before = listElements(doc, 'd1');
  const { camera } = reader.getState();
  reader.pickTool('rect');
  reader.press({ x: 400, y: 300 }, MOUSE);
  reader.moveTo({ x: 450, y: 300 }, false);
  reader.release({ x: 450, y: 300 });
  expect(reader.getState().camera.x).not.toBe(camera.x);
  for (const key of ['Tab', 'Delete', 'ArrowUp', ']', 'Enter', 'x']) {
    pressKey(reader, { key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false });
  }
  for (const key of ['d', 'z']) {
    pressKey(reader, { key, shiftKey: false, ctrlKey: true, metaKey: false, altKey: false });
  }
  reader.writeAt({ x: 10, y: 10 });
  expect(reader.getState().writing).toBeNull();
  expect(listElements(doc, 'd1')).toEqual(before);
  reader.close();
});
