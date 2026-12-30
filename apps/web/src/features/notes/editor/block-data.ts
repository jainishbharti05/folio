import {
  addElement,
  getDrawings,
  getTasks,
  getTitle,
  listElements,
  type DrawingElement,
} from '@folio/document';
import {
  COPIED_ELEMENTS,
  DRAWING_BLOCK,
  DRAWING_ID,
  fixBlockIds,
  readNewBlocks,
} from '@folio/document/content';
import { Extension } from '@tiptap/core';
import { isChangeOrigin } from '@tiptap/extension-collaboration';
import { Fragment, Slice, type Node } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';
import { undoManagerOf, type TaskEditor } from './tasks';

/** The drawings in the open note. */
export class NoteDrawings {
  readonly #doc: Y.Doc;
  readonly #started = new Set<string>();

  constructor(doc: Y.Doc) {
    this.#doc = doc;
  }

  /** A drawing that was just inserted opens for drawing by itself, once. */
  isStarted(drawingId: string): boolean {
    return this.#started.has(drawingId);
  }

  forgetStarted(drawingId: string): void {
    this.#started.delete(drawingId);
  }

  start(drawingId: string): void {
    this.#started.add(drawingId);
  }

  /** Part of the edit that pasted the block, so one Undo takes back both. */
  copy(from: string | null, to: string, elements: readonly DrawingElement[] | null): void {
    const copied = elements ?? (from ? listElements(this.#doc, from) : []);
    if (copied.length === 0) return;
    this.#doc.transact(() => {
      for (const element of copied) addElement(this.#doc, to, element);
    }, ySyncPluginKey);
  }

  /** Puts the elements into the blocks that go to the clipboard, for pasting in another note. */
  readonly pack = (slice: Slice): Slice =>
    new Slice(this.#packInside(slice.content), slice.openStart, slice.openEnd);

  #packInside(content: Fragment): Fragment {
    const nodes: Node[] = [];
    content.forEach((node) => {
      if (node.type.name === DRAWING_BLOCK) {
        const elements = listElements(this.#doc, String(node.attrs[DRAWING_ID]));
        nodes.push(node.type.create({ ...node.attrs, [COPIED_ELEMENTS]: elements }));
      } else nodes.push(node.isLeaf ? node : node.copy(this.#packInside(node.content)));
    });
    return Fragment.from(nodes);
  }
}

/** Keeps the data of tasks and drawings, which is next to the text, in step with their blocks. */
export const BlockData = Extension.create<{ tasks: TaskEditor; drawings: NoteDrawings }>({
  name: 'folioBlockData',

  onCreate() {
    const { doc } = this.options.tasks;
    undoManagerOf(this.editor)?.addToScope([getTitle(doc), getTasks(doc), getDrawings(doc)]);
  },

  onTransaction({ appendedTransactions }) {
    const { tasks, drawings } = this.options;
    for (const { type, id, copyOf, elements } of appendedTransactions.flatMap(readNewBlocks)) {
      if (type === DRAWING_BLOCK) drawings.copy(copyOf, id, elements);
      else tasks.add(id, copyOf);
    }
  },

  addProseMirrorPlugins() {
    const { tasks, drawings } = this.options;
    return [
      new Plugin({
        props: { transformCopied: drawings.pack },
        appendTransaction: (transactions, before, after) => {
          // Other people's blocks get their ids where they are made.
          const isLocal = transactions.some((tr) => tr.docChanged && !isChangeOrigin(tr));
          const fix = isLocal ? fixBlockIds(transactions, before, after, tasks.newId) : null;
          for (const { type, id, copyOf } of fix ? readNewBlocks(fix) : []) {
            if (type === DRAWING_BLOCK && !copyOf) drawings.start(id);
          }
          return fix;
        },
      }),
    ];
  },
});
