import {
  IMAGE_LIMITS,
  IMAGE_WIDTHS,
  isImageType,
  LARGE_UPLOAD_BYTES,
  type ImageType,
} from '@folio/protocol';

export interface ReadImage {
  data: ArrayBuffer;
  type: ImageType;
  width: number;
  height: number;
}

/** Says what is wrong and what to do, for the message at the bottom of the screen. */
export class ImageProblem extends Error {
  override name = 'ImageProblem';
}

/** Checks a file before it is stored, so nothing is added that the server would refuse. */
export async function readImageFile(file: File): Promise<ReadImage> {
  const { type } = file;
  if (!isImageType(type)) {
    throw new ImageProblem(`Images can be JPEG, PNG or WebP, and "${file.name}" is not.`);
  }
  if (file.size > IMAGE_LIMITS.bytes) {
    throw new ImageProblem(
      `"${file.name}" is larger than 10 MB. Save a smaller copy and add that.`,
    );
  }
  const { width, height } = await measure(file);
  if (width * height > IMAGE_LIMITS.pixels) {
    throw new ImageProblem(
      `"${file.name}" has more than 40 megapixels. Save a smaller copy and add that.`,
    );
  }
  const copy = file.size > LARGE_UPLOAD_BYTES ? await makeSmaller(file) : null;
  const upload = copy && isImageType(copy.type) ? { blob: copy, type: copy.type } : null;
  return {
    data: await (upload?.blob ?? file).arrayBuffer(),
    type: upload?.type ?? type,
    width,
    height,
  };
}

const COPY_QUALITY = 0.9;

/**
 * As wide as the largest copy that the server keeps, so nothing is lost. Null if this browser
 * can't do it or the result is no smaller.
 */
async function makeSmaller(file: File): Promise<Blob | null> {
  const isPhoto = file.type === 'image/jpeg';
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(bitmap.width, IMAGE_WIDTHS.large);
    canvas.height = Math.round((bitmap.height * canvas.width) / bitmap.width);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    // A browser that can't write WebP writes PNG, which keeps what is see-through too.
    const copy = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, isPhoto ? 'image/jpeg' : 'image/webp', COPY_QUALITY),
    );
    return copy && copy.size < file.size ? copy : null;
  } catch {
    return null;
  }
}

/** As it is shown: a photo may be stored lying on its side. */
async function measure(file: File): Promise<{ width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    return { width, height };
  } catch {
    throw new ImageProblem(`"${file.name}" can't be read. The file may be damaged.`);
  }
}

/** Opens the browser's file dialog. It has to be called while a click or key press is handled. */
export function chooseImageFiles(onChosen: (files: File[]) => void): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/webp';
  input.multiple = true;
  input.addEventListener('change', () => onChosen([...(input.files ?? [])]));
  input.click();
}

/**
 * The files in a paste or a drop, unless it is really text: Word and Excel add a picture of
 * what was copied.
 */
export function filesIn(data: DataTransfer | null): File[] {
  if (!data) return [];
  const html = new DOMParser().parseFromString(data.getData('text/html'), 'text/html');
  const isText = html.body.textContent.trim() !== '';
  return isText ? [] : [...data.files];
}
