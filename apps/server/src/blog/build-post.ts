import {
  getTitle,
  listElements,
  MAIN_DRAWING,
  readLook,
  repairEmptyBlocks,
  getBody,
  summarize,
  type NoteLook,
} from '@folio/document';
import type { ImageAttributes } from '@folio/document/content';
import { IMAGE_WIDTHS, type ImageSize, type PostCheck, toSlug } from '@folio/protocol';
import * as Y from 'yjs';
import { html, join, text, type Html } from './html';
import { renderBody } from './render-body';
import { renderDrawing } from './render-drawing';

export interface PostContent {
  title: string;
  description: string;
  look: NoteLook;
  body: Html;
  /** The images in it, in their order. */
  imageIds: string[];
  check: Omit<PostCheck, 'slug'> & { suggestedSlug: string };
}

/** Where a reader's browser finds an image. `index` counts the images of the post from 0. */
export type AddressOfImage = (image: { id: string; index: number }, size: ImageSize) => string;

/** The width of the text in post.css, without its margins. */
const TEXT_WIDTH = { normal: 664, wide: 1004 };
const PHONE = 700;

/** Reads a note as a post. `storedImages` are the ids that the server has files of. */
export function buildPost(
  updates: readonly Uint8Array[],
  storedImages: ReadonlySet<string>,
  addressOf: AddressOfImage,
): PostContent {
  const doc = new Y.Doc();
  doc.transact(() => {
    for (const update of updates) Y.applyUpdate(doc, update);
  });
  repairEmptyBlocks(getBody(doc));
  const look = readLook(doc);
  const imageIds: string[] = [];
  let [imagesWithoutAlt, missingImages] = [0, 0];

  const renderImage = (image: ImageAttributes): Html | null => {
    if (!image.alt) imagesWithoutAlt += 1;
    const id = image.imageId;
    if (!id || !storedImages.has(id)) {
      missingImages += 1;
      return null;
    }
    let index = imageIds.indexOf(id);
    if (index < 0) index = imageIds.push(id) - 1;
    return renderFigure(image, {
      isFirst: imageIds.length === 1,
      textWidth: TEXT_WIDTH[look.width],
      addressOf: (size) => addressOf({ id, index }, size),
    });
  };

  const drawing = renderDrawing(listElements(doc, MAIN_DRAWING));
  const body = join([renderBody(doc, renderImage), ...(drawing ? [drawing] : [])]);
  const { preview: description } = summarize(doc);
  const title = getTitle(doc).toJSON().trim();
  doc.destroy();
  return {
    title,
    description,
    look,
    body,
    imageIds,
    check: {
      suggestedSlug: toSlug(title),
      hasTitle: title !== '',
      imagesWithoutAlt,
      missingImages,
    },
  };
}

interface Placing {
  isFirst: boolean;
  textWidth: number;
  addressOf: (size: ImageSize) => string;
}

function renderFigure(
  { width, height, size, alt, caption }: ImageAttributes,
  { isFirst, textWidth, addressOf }: Placing,
): Html {
  const share = size / 100;
  // The server never makes an image larger, so a small one is the same in both sizes.
  const files = Object.entries(IMAGE_WIDTHS).map(
    ([name, largest]) => `${addressOf(name as ImageSize)} ${Math.min(largest, width)}w`,
  );
  const isSmall = width <= IMAGE_WIDTHS.small;
  const shown = Math.round(Math.min(textWidth, width) * share);
  return html(
    'figure',
    { class: 'image post-image', style: `width: calc(min(100%, ${width}px) * ${share})` },
    html('img', {
      src: addressOf(isSmall ? 'small' : 'large'),
      srcset: isSmall ? null : files.join(', '),
      sizes: isSmall ? null : `(max-width: ${PHONE}px) ${Math.round(share * 100)}vw, ${shown}px`,
      width,
      height,
      alt,
      loading: isFirst ? null : 'lazy',
      decoding: 'async',
    }),
    ...(caption ? [html('figcaption', {}, text(caption))] : []),
  );
}
