import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import {
  changeLook,
  COVER_PALETTES,
  COVER_PATTERNS,
  createPageState,
  DEFAULT_COVER,
  getBody,
  getPlainText,
  getTitle,
  randomCover,
  readLook,
  renderCover,
  summarize,
  updateText,
} from '../src/index';

function paragraph(text: string, format?: Record<string, object>): Y.XmlElement {
  const element = new Y.XmlElement('paragraph');
  const content = new Y.XmlText();
  content.insert(0, text, format);
  element.insert(0, [content]);
  return element;
}

describe('summary', () => {
  test('reads the title, the first words without formatting, and the cover', () => {
    const doc = new Y.Doc();
    const cover = { pattern: 'leaf', palette: 2, seed: 7 } as const;
    Y.applyUpdate(doc, createPageState(cover));
    getTitle(doc).insert(0, '  Website move ');
    getBody(doc).insert(0, [paragraph('The old host', { bold: {} }), paragraph('stops soon.')]);
    expect(summarize(doc)).toEqual({
      title: 'Website move',
      preview: 'The old host stops soon.',
      cover,
    });
  });

  test('plain text has the title and one line per block', () => {
    const doc = new Y.Doc();
    getTitle(doc).insert(0, 'Trip');
    getBody(doc).insert(0, [paragraph('Night train'), paragraph('Ask Ben', { italic: {} })]);
    expect(getPlainText(doc)).toBe('Trip\nNight train\nAsk Ben');
  });

  test('cuts long text', () => {
    const doc = new Y.Doc();
    getBody(doc).insert(0, [paragraph('word '.repeat(500))]);
    expect(summarize(doc).preview.length).toBeLessThanOrEqual(160);
  });
});

describe('look', () => {
  test('a damaged choice falls back and leaves the others alone', () => {
    const doc = new Y.Doc();
    changeLook(doc, { font: 'serif', icon: 'map' });
    doc.getMap('look').set('cover', { pattern: 'wave', palette: 99, seed: '<script>' });
    doc.getMap('look').set('width', 'enormous');
    expect(readLook(doc)).toEqual({
      cover: DEFAULT_COVER,
      icon: 'map',
      font: 'serif',
      textSize: 'normal',
      width: 'normal',
    });
  });

  test('two people changing different choices both succeed', () => {
    const asha = new Y.Doc();
    const ben = new Y.Doc();
    changeLook(asha, { font: 'mono' });
    changeLook(ben, { width: 'wide' });
    Y.applyUpdate(asha, Y.encodeStateAsUpdate(ben));
    Y.applyUpdate(ben, Y.encodeStateAsUpdate(asha));
    expect(readLook(asha)).toMatchObject({ font: 'mono', width: 'wide' });
    expect(readLook(ben)).toEqual(readLook(asha));
  });
});

describe('updateText', () => {
  test.each([
    ['', 'Trip'],
    ['Trip', ''],
    ['Trip to Hampi', 'Trip to Mysore'],
    ['aaa', 'aa'],
    ['aa', 'aaa'],
    ['same', 'same'],
  ])('turns %j into %j', (before, after) => {
    const text = new Y.Doc().getText('title');
    text.insert(0, before);
    updateText(text, after);
    expect(text.toJSON()).toBe(after);
  });

  test('keeps both edits when two people change different ends', () => {
    const asha = new Y.Doc();
    getTitle(asha).insert(0, 'Trip');
    const ben = new Y.Doc();
    Y.applyUpdate(ben, Y.encodeStateAsUpdate(asha));

    updateText(getTitle(asha), 'Our Trip');
    updateText(getTitle(ben), 'Trip in January');
    Y.applyUpdate(asha, Y.encodeStateAsUpdate(ben));
    expect(getTitle(asha).toJSON()).toBe('Our Trip in January');
  });
});

describe('covers', () => {
  const everyCover = COVER_PATTERNS.flatMap((pattern) =>
    COVER_PALETTES.map((_, palette) => ({ pattern, palette, seed: 3 })),
  );

  test.each(everyCover)('$pattern with palette $palette is the same every time', (cover) => {
    for (const shape of ['card', 'wide'] as const) {
      const svg = renderCover(cover, shape);
      expect(svg).toBe(renderCover(cover, shape));
      expect(svg).not.toMatch(/NaN|undefined/);
    }
  });

  test('random covers stay in range at both ends', () => {
    for (const value of [0, 0.999999]) {
      expect(() =>
        renderCover(
          randomCover(() => value),
          'card',
        ),
      ).not.toThrow();
    }
  });
});
