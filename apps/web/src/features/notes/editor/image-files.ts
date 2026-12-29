import { IMAGE_LIMITS, isImageType, type ImageType } from '@folio/protocol';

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
  return { data: await file.arrayBuffer(), type, width, height };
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
