/** What the app sends and the server takes. No SVG, because it can carry scripts. */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export const IMAGE_LIMITS = { bytes: 10 * 1024 * 1024, pixels: 40_000_000 } as const;
/** The app makes a larger file smaller first. Some hosts refuse requests over 4.5 MB. */
export const LARGE_UPLOAD_BYTES = 4 * 1024 * 1024;

/** The server keeps an image in these widths. A smaller one is not made larger. */
export const IMAGE_WIDTHS = { small: 800, large: 1600 } as const;
export type ImageSize = keyof typeof IMAGE_WIDTHS;

export function isImageType(type: string): type is ImageType {
  return (IMAGE_TYPES as readonly string[]).includes(type);
}

export function imagePath(pageId: string, imageId: string): string {
  return `/api/pages/${pageId}/images/${imageId}`;
}
