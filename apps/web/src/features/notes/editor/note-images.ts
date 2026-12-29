import { IMAGE_BLOCK, type ImageAttributes } from '@folio/document/content';
import type { Images } from '@folio/sync-client';
import { Extension, type Editor } from '@tiptap/core';
import { isChangeOrigin } from '@tiptap/extension-collaboration';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { Plugin, type EditorState } from '@tiptap/pm/state';
import { chooseImageFiles, filesIn, ImageProblem, readImageFile } from './image-files';
import { goOnBelow } from './leave-block';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    noteImages: {
      /** Opens the file dialog. What is chosen goes where the cursor is. */
      chooseImages: () => ReturnType;
    };
  }
}

interface NoteImagesOptions {
  images: Images;
  pageId: string;
  /** The name others see while they wait for the file. */
  addedBy: string;
  newId: () => string;
  onProblem: (text: string) => void;
}

/** Places that hold text only. An image goes below them. */
const TEXT_ONLY = new Set(['codeBlock', 'detailsSummary']);
const DEVICE_FULL = "The image couldn't be saved. This device may be full.";
const NOT_HERE_YET =
  "The image couldn't be copied, because its file isn't on this device yet. Copy it again when you can see it.";

/** Puts image files into the open note, and takes care of those that are pasted from others. */
export class NoteImages {
  readonly #options: NoteImagesOptions;

  constructor(options: NoteImagesOptions) {
    this.#options = options;
  }

  /** Stores each file on this device first, and then adds a block for it. */
  async insert(editor: Editor, files: readonly File[], position?: number): Promise<void> {
    const { images, pageId, addedBy, newId, onProblem } = this.#options;
    let at = position;
    for (const file of files) {
      try {
        const { data, type, width, height } = await readImageFile(file);
        const imageId = newId();
        await images.add({ pageId, id: imageId }, { data, type });
        if (editor.isDestroyed) return;
        at = insertBlock(editor, { imageId, width, height, addedBy }, at);
      } catch (error) {
        onProblem(error instanceof ImageProblem ? error.message : DEVICE_FULL);
      }
    }
    if (at !== undefined && at !== position) goOnBelow(editor, at);
  }

  /** The block names the other note only until its file is here. */
  receive(from: string, imageId: string): void {
    const { images, pageId, onProblem } = this.#options;
    if (from === pageId) return;
    images.copy({ pageId: from, id: imageId }, pageId).then(
      (isCopied) => {
        if (!isCopied) onProblem(NOT_HERE_YET);
      },
      () => onProblem(DEVICE_FULL),
    );
  }

  /** Writes into copied blocks which note has their files. */
  readonly pack = (slice: Slice): Slice =>
    new Slice(this.#packInside(slice.content), slice.openStart, slice.openEnd);

  #packInside(content: Fragment): Fragment {
    const nodes: Node[] = [];
    content.forEach((node) => {
      if (node.type.name === IMAGE_BLOCK) {
        nodes.push(node.type.create({ ...node.attrs, copiedFrom: this.#options.pageId }));
      } else nodes.push(node.isLeaf ? node : node.copy(this.#packInside(node.content)));
    });
    return Fragment.from(nodes);
  }
}

/** Returns where the block ends. */
function insertBlock(
  editor: Editor,
  attributes: Partial<ImageAttributes>,
  position?: number,
): number {
  const { $from } = editor.state.selection;
  const below = TEXT_ONLY.has($from.parent.type.name) ? $from.after(1) : undefined;
  const block = { type: IMAGE_BLOCK, attrs: attributes };
  const at = Math.min(position ?? below ?? $from.pos, editor.state.doc.content.size);
  editor.commands.insertContentAt(at, block);
  let end = editor.state.doc.content.size;
  editor.state.doc.descendants((node, pos) => {
    if (node.attrs['imageId'] === attributes.imageId) end = pos + node.nodeSize;
  });
  return end;
}

export const ImageInput = Extension.create<{ noteImages: NoteImages }>({
  name: 'folioImageInput',

  addCommands() {
    const { noteImages } = this.options;
    return {
      chooseImages:
        () =>
        ({ editor, dispatch }) => {
          if (dispatch) {
            chooseImageFiles((files) => void noteImages.insert(editor, files));
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const { noteImages } = this.options;
    const { editor } = this;
    const insert = (event: Event, files: File[], position?: number) => {
      if (files.length === 0) return false;
      event.preventDefault();
      void noteImages.insert(editor, files, position);
      return true;
    };
    return [
      new Plugin({
        props: {
          transformCopied: noteImages.pack,
          handlePaste: (_view, event) => insert(event, filesIn(event.clipboardData)),
          handleDrop: (view, event, _slice, isMove) => {
            const place = view.posAtCoords({ left: event.clientX, top: event.clientY });
            return !isMove && insert(event, filesIn(event.dataTransfer), place?.pos);
          },
        },
        appendTransaction: (transactions, _before, after) => {
          const isLocal = transactions.some((tr) => tr.docChanged && !isChangeOrigin(tr));
          return isLocal ? receivePasted(after, noteImages) : null;
        },
      }),
    ];
  },
});

function receivePasted(state: EditorState, noteImages: NoteImages) {
  const fix = state.tr;
  state.doc.descendants((node, pos) => {
    if (node.type.name !== IMAGE_BLOCK) return !node.isTextblock;
    const { copiedFrom, imageId } = node.attrs as ImageAttributes;
    if (!copiedFrom) return false;
    if (imageId) noteImages.receive(copiedFrom, imageId);
    fix.setNodeAttribute(pos, 'copiedFrom', null);
    return false;
  });
  return fix.docChanged ? fix : null;
}
