import { mergeAttributes, Node } from '@tiptap/core';
import { IMAGE_BLOCK, IMAGE_ID } from '../images/image-block';

/** In percent. Smaller ones are hard to click. */
export const SMALLEST_IMAGE = 10;

export interface ImageAttributes {
  /** The file is kept beside the document, under this id. */
  imageId: string | null;
  /** In pixels, so the place has the right shape before the file is here. */
  width: number;
  height: number;
  /** Share of the largest width it can have, in percent. */
  size: number;
  /** For people who can't see it. */
  alt: string;
  caption: string;
  /** Whose device has the file until it is uploaded. */
  addedBy: string;
  /** The page it was copied from, only while the block is on the clipboard. */
  copiedFrom: string | null;
}

const LARGEST_SIDE = 65_535;
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** An image in a note. The block has all but the file itself. */
export const Image = Node.create({
  name: IMAGE_BLOCK,
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      ...attribute('imageId', null, asId),
      ...attribute('width', 1, between(1, LARGEST_SIDE, 1)),
      ...attribute('height', 1, between(1, LARGEST_SIDE, 1)),
      ...attribute('size', 100, between(SMALLEST_IMAGE, 100, 100)),
      ...attribute('alt', '', asText),
      ...attribute('caption', '', asText),
      ...attribute('addedBy', '', asText),
      ...attribute('copiedFrom', null, asId),
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-image]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const { caption, alt } = node.attrs as ImageAttributes;
    // Programs that don't know this block still get the words.
    return ['figure', mergeAttributes(HTMLAttributes), ['figcaption', caption || alt]];
  },
});

/** One attribute and how it goes to the clipboard and back. */
function attribute<Value extends string | number | null>(
  key: keyof ImageAttributes,
  fallback: Value,
  read: (value: string) => Value,
) {
  const name = `data-${key === IMAGE_ID ? 'image' : key.toLowerCase()}`;
  return {
    [key]: {
      default: fallback,
      parseHTML: (element: HTMLElement) => {
        const value = element.getAttribute(name);
        return value === null ? fallback : read(value);
      },
      renderHTML: (attributes: Record<string, unknown>) => {
        const value = attributes[key] as Value;
        return value === fallback ? {} : { [name]: String(value) };
      },
    },
  };
}

/** Anything can be on the clipboard, so numbers are kept within reason. */
function between(smallest: number, largest: number, fallback: number) {
  return (value: string) => {
    const number = Math.round(Number(value));
    return number >= smallest && number <= largest ? number : fallback;
  };
}

const asText = (value: string) => value;
const asId = (value: string) => (UUID.test(value) ? value : null);
