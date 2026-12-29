import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import {
  COVER_PALETTES,
  COVER_PATTERNS,
  createPageState,
  DEFAULT_COVER,
  getBody,
  getPlainText,
  getTitle,
  randomCover,
  readCover,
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

  test('uses the default cover when the stored one makes no sense', () => {
    const doc = new Y.Doc();
    doc.getMap('look').set('cover', { pattern: 'wave', palette: 99, seed: '<script>' });
    expect(readCover(doc)).toEqual(DEFAULT_COVER);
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
