import { getSchema } from '@tiptap/core';
import { describe, expect, test } from 'vitest';
import * as Y from 'yjs';
import { contentExtensions, IMAGE_BLOCK } from '../src/content/index';
import { getBody, getPlainText, listImageIds } from '../src/index';

const ID = '5b0c4f7e-0d2f-4a53-9c5e-0f6a1c8a7d10';

function image(attributes: Record<string, string>): Y.XmlElement {
  const block = new Y.XmlElement(IMAGE_BLOCK);
  for (const [name, value] of Object.entries(attributes)) block.setAttribute(name, value);
  return block;
}

describe('images in a page', () => {
  test('each one is listed once, also inside other blocks', () => {
    const doc = new Y.Doc();
    const quote = new Y.XmlElement('blockquote');
    quote.insert(0, [image({ imageId: 'b' })]);
    getBody(doc).insert(0, [image({ imageId: 'a' }), quote, image({ imageId: 'a' }), image({})]);
    expect(listImageIds(doc)).toEqual(['a', 'b']);
  });

  test('stand for their caption in plain text, or for what they show', () => {
    const doc = new Y.Doc();
    getBody(doc).insert(0, [
      image({ caption: 'Saturday', alt: 'A stall' }),
      image({ caption: '', alt: 'Two crates of beans' }),
    ]);
    expect(getPlainText(doc)).toBe('\nSaturday\nTwo crates of beans');
  });
});

describe('an image from the clipboard', () => {
  const type = getSchema(contentExtensions()).nodes[IMAGE_BLOCK];

  /** What the editor makes of a pasted figure. No browser is needed for that. */
  function paste(data: Record<string, string>): object | undefined {
    const element = { getAttribute: (name: string) => data[name] ?? null };
    const read = type?.spec.parseDOM?.[0]?.getAttrs as (from: typeof element) => object;
    return type?.create(read(element)).attrs;
  }

  test('keeps its fields', () => {
    const data = {
      'data-image': ID,
      'data-width': '1200',
      'data-height': '800',
      'data-size': '40',
      'data-alt': 'A stall',
      'data-copiedfrom': ID,
    };
    expect(paste(data)).toMatchObject({
      imageId: ID,
      width: 1200,
      height: 800,
      size: 40,
      alt: 'A stall',
      copiedFrom: ID,
    });
  });

  test('gets sound values where another program wrote nonsense', () => {
    const data = { 'data-image': '../../x', 'data-width': '-5', 'data-size': '9e9' };
    expect(paste(data)).toMatchObject({ imageId: null, width: 1, size: 100 });
  });
});
