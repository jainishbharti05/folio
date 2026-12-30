import { z } from 'zod';

const SLUG_LENGTH = 80;

/** The readable part of a post's address. */
export const slugSchema = z
  .string()
  .regex(/^[a-z\d]+(-[a-z\d]+)*$/)
  .max(SLUG_LENGTH);

/** The post of a note, as its owners see it. */
export const postSchema = z.object({
  slug: slugSchema,
  /** What finds the post. It never changes, so the slug can. */
  publicId: z.string().regex(/^[a-z\d]{10}$/),
  /** Only a published one can be read. */
  status: z.enum(['draft', 'published', 'unpublished']),
  publishedAt: z.iso.datetime().nullable(),
  /** The note was edited since. Readers see those edits after republishing. */
  hasNewerChanges: z.boolean(),
});
export type Post = z.infer<typeof postSchema>;

export const newPostSchema = z.object({ slug: slugSchema });

/** What the server would publish now. */
export const postCheckSchema = z.object({
  /** For a note that was never published, made from its title. */
  slug: slugSchema,
  hasTitle: z.boolean(),
  /** Images that say nothing to people who can't see them. */
  imagesWithoutAlt: z.number().int(),
  /** Images that are not uploaded. The post leaves them out. */
  missingImages: z.number().int(),
});
export type PostCheck = z.infer<typeof postCheckSchema>;

/** "Émile's café: day 1" becomes "emiles-cafe-day-1". */
export function toSlug(text: string): string {
  const slug = text
    .normalize('NFKD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase()
    .replace(/[^a-z\d]+/g, '-')
    .slice(0, SLUG_LENGTH)
    .replace(/^-|-$/g, '');
  return slug || 'post';
}

/** Where everyone can read the post of a page. */
export const publishedPostSchema = z.object({ path: z.string().startsWith('/p/') });

export function postPath({ slug, publicId }: Pick<Post, 'slug' | 'publicId'>): string {
  return `/p/${slug}-${publicId}`;
}
