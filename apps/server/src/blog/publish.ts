import { randomUUID } from 'node:crypto';
import {
  addRevision,
  findPost,
  listStoredImages,
  publishRevision,
  readPostSource,
  startPost,
  type Database,
} from '@folio/db';
import { postPath, type ImageSize, type PostCheck } from '@folio/protocol';
import type { ObjectStore } from '../images/object-store';
import { copyImage, IMAGE_SIZES } from '../images/page-images';
import { buildPost } from './build-post';
import { renderPostPage } from './post-page';

export const PAGE_FILE = 'index.html';
const PAGE_TYPE = 'text/html; charset=utf-8';

export interface Author {
  id: string;
  name: string;
}

/** Where the files of one version are, in the object store. */
export function revisionFile(publicId: string, revisionId: string, name: string): string {
  return `public/${publicId}/${revisionId}/${name}`;
}

const imageFile = (index: number, size: ImageSize) => `${index + 1}-${size}.webp`;

/** What the server would publish now, with what its owner may want to change first. */
export async function checkPost(db: Database, pageId: string): Promise<PostCheck> {
  const { updates } = await readPostSource(db, pageId);
  const stored = await listStoredImages(db, pageId);
  const { check } = buildPost(updates, stored, () => '');
  const { suggestedSlug, ...rest } = check;
  const post = await findPost(db, pageId);
  return { ...rest, slug: post?.slug ?? suggestedSlug };
}

/** The post as it would look now. Its images come from the note, so only its people see them. */
export async function previewPost(
  db: Database,
  pageId: string,
  author: Author,
  addressOfImage: (imageId: string, size: ImageSize) => string,
): Promise<string> {
  const { updates } = await readPostSource(db, pageId);
  const stored = await listStoredImages(db, pageId);
  const post = await findPost(db, pageId);
  const content = buildPost(updates, stored, ({ id }, size) => addressOfImage(id, size));
  const now = new Date();
  return renderPostPage({
    ...content,
    author: author.name,
    publishedAt: post?.firstPublishedAt ?? now,
    updatedAt: post?.firstPublishedAt ? now : null,
    address: '',
    picture: null,
    isPreview: true,
  });
}

interface Publication {
  pageId: string;
  slug: string;
  author: Author;
  /** Where the app is, such as https://folio.example. */
  origin: string;
}

/**
 * Copies the note into a new version of its post. All files are stored before readers get it, so
 * a failure on the way leaves them with the earlier one. False if the note was deleted meanwhile.
 */
export async function publishPost(
  db: Database,
  store: ObjectStore,
  { pageId, slug, author, origin }: Publication,
): Promise<boolean> {
  const { updates, editCount } = await readPostSource(db, pageId);
  const stored = await listStoredImages(db, pageId);
  const post = await startPost(db, pageId, slug);
  const revisionId = randomUUID();
  const addressOf = (index: number, size: ImageSize) =>
    `/p/files/${post.publicId}/${revisionId}/${imageFile(index, size)}`;

  const content = buildPost(updates, stored, ({ index }, size) => addressOf(index, size));
  const now = new Date();
  const page = renderPostPage({
    ...content,
    author: author.name,
    publishedAt: post.firstPublishedAt ?? now,
    updatedAt: post.firstPublishedAt ? now : null,
    address: origin + postPath({ slug, publicId: post.publicId }),
    picture: content.imageIds.length > 0 ? origin + addressOf(0, 'large') : null,
  });

  const nameOf = (file: string) => revisionFile(post.publicId, revisionId, file);
  const images = content.imageIds.flatMap((id, index) =>
    IMAGE_SIZES.map((size) => ({ id, size, name: nameOf(imageFile(index, size)) })),
  );
  await addRevision(db, {
    id: revisionId,
    postId: post.id,
    publishedBy: author.id,
    editCount,
    files: [...images.map(({ name }) => name), nameOf(PAGE_FILE)],
  });
  for (const { id, size, name } of images) await copyImage(store, { pageId, id }, size, name);
  await store.put(nameOf(PAGE_FILE), Buffer.from(page), PAGE_TYPE);
  return publishRevision(db, { postId: post.id, revisionId, slug, userId: author.id });
}
