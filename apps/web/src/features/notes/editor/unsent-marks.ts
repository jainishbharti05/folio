import { findUnsentBlocks, type ImageKey, type OpenDocument } from '@folio/sync-client';
import { Extension, type Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { useEffect } from 'react';
import { useNotes } from '../../../data/NotesProvider';
import { useLasting } from '../../../data/useLasting';
import { useSyncProgress, useSyncStatus } from '../../../data/useSyncStatus';
import { SHOW_SYNCING_AFTER_MS } from '../../../sync/sync-label';

const marks = new PluginKey<DecorationSet>('unsent-marks');
/** Marks follow typing with this delay, because finding them reads the whole note. */
const UPDATE_DELAY_MS = 150;

/** Draws the blue mark beside blocks. `useUnsentMarks` decides which. */
export const UnsentMarks = Extension.create({
  name: 'unsentMarks',
  addProseMirrorPlugins: () => [
    new Plugin<DecorationSet>({
      key: marks,
      state: {
        init: () => DecorationSet.empty,
        apply: (transaction, current) => {
          const blocks = transaction.getMeta(marks) as readonly number[] | undefined;
          return blocks
            ? decorate(transaction.doc, blocks)
            : current.map(transaction.mapping, transaction.doc);
        },
      },
      props: { decorations: (state) => marks.getState(state) },
    }),
  ],
});

function decorate(doc: Node, blocks: readonly number[]): DecorationSet {
  const decorations: Decoration[] = [];
  doc.forEach((node, offset, index) => {
    if (!blocks.includes(index)) return;
    decorations.push(Decoration.node(offset, offset + node.nodeSize, { class: 'unsent' }));
  });
  return DecorationSet.create(doc, decorations);
}

/** The text of a block may be on the server while its image is not. */
function blocksWithImages(doc: Node, images: readonly ImageKey[]): number[] {
  const ids = new Set(images.map(({ id }) => id));
  const blocks: number[] = [];
  if (ids.size === 0) return blocks;
  doc.forEach((block, _offset, index) => {
    const isImage = (node: Node) => ids.has(String(node.attrs['imageId']));
    let hasImage = isImage(block);
    block.descendants((node) => {
      hasImage ||= isImage(node);
    });
    if (hasImage) blocks.push(index);
  });
  return blocks;
}

/** Marks the blocks that are only on this device, once that lasts long enough to matter. */
export function useUnsentMarks(editor: Editor | null, { pageId, doc }: OpenDocument): void {
  const { store } = useNotes();
  const { connection, unsentImages } = useSyncStatus();
  const isLate = useLasting(useSyncProgress(pageId) === 'syncing', SHOW_SYNCING_AFTER_MS);
  const isShown = isLate || (connection !== 'online' && connection !== 'connecting');

  useEffect(() => {
    if (!editor || !isShown) return;
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (blocks: readonly number[]) => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(marks, blocks));
    };
    const update = async () => {
      const blocks = await findUnsentBlocks(store, pageId, doc);
      if (!left) show([...blocks, ...blocksWithImages(editor.state.doc, unsentImages)]);
    };
    // Only a hint. If reading fails, the status in the header still tells the truth.
    const updateSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void update().catch(() => undefined), UPDATE_DELAY_MS);
    };
    updateSoon();
    const stopListening = store.subscribe((event) => {
      if ('pageId' in event && event.pageId === pageId) updateSoon();
    });
    return () => {
      left = true;
      clearTimeout(timer);
      stopListening();
      show([]);
    };
  }, [editor, isShown, store, pageId, doc, unsentImages]);
}
