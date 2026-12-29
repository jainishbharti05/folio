import * as Y from 'yjs';
import { getBody } from '../page-document';
import { IMAGE_BLOCK, IMAGE_ID } from './image-block';

/** The images that a page uses, each once. The files are not in the document. */
export function listImageIds(doc: Y.Doc): string[] {
  const ids = new Set<string>();
  const isImage = (node: unknown) => node instanceof Y.XmlElement && node.nodeName === IMAGE_BLOCK;
  for (const block of getBody(doc).createTreeWalker(isImage)) {
    const id = block instanceof Y.XmlElement ? block.getAttribute(IMAGE_ID) : undefined;
    if (id) ids.add(id);
  }
  return [...ids];
}
