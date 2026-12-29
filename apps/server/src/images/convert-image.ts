import { IMAGE_LIMITS, IMAGE_WIDTHS, type ImageSize } from '@folio/protocol';
import sharp from 'sharp';

export interface ConvertedImage {
  /** Of the largest version. */
  width: number;
  height: number;
  files: Record<ImageSize, Buffer<ArrayBuffer>>;
}

/** The file is not an image that Folio takes, whatever the request called it. */
export class UnreadableImage extends Error {
  override name = 'UnreadableImage';
}

const FORMATS = new Set(['jpeg', 'png', 'webp']);
const QUALITY = 82;

/**
 * Draws the picture anew as WebP. Only the pixels survive: where and with which camera it was
 * taken, and anything hidden in the file, is gone.
 */
export async function convertImage(file: Buffer): Promise<ConvertedImage> {
  const picture = sharp(file, { limitInputPixels: IMAGE_LIMITS.pixels, failOn: 'error' });
  try {
    const { format } = await picture.metadata();
    if (!FORMATS.has(format)) throw new Error(`The format is ${format}.`);
    const shrink = async (size: ImageSize) =>
      picture
        .clone()
        // A phone stores a photo as it was held and adds how to turn it.
        .autoOrient()
        .resize({ width: IMAGE_WIDTHS[size], withoutEnlargement: true })
        .webp({ quality: QUALITY })
        .toBuffer({ resolveWithObject: true });
    const large = await shrink('large');
    const small = await shrink('small');
    return {
      width: large.info.width,
      height: large.info.height,
      files: { small: Buffer.from(small.data), large: Buffer.from(large.data) },
    };
  } catch (error) {
    throw new UnreadableImage('This file could not be read as an image.', { cause: error });
  }
}
