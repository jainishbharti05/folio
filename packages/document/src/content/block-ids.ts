import type { Node } from '@tiptap/pm/model';
import { PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Mapping } from '@tiptap/pm/transform';
import type { DrawingElement } from '../drawing/element';
import { TASK_BLOCK, TASK_ID } from '../tasks/task-block';
import { COPIED_ELEMENTS, DRAWING_BLOCK, DRAWING_ID } from './drawing';

/** Blocks whose other data is in a map of the page, under the id that is in this attribute. */
const ID_ATTRIBUTES: Readonly<Record<string, string>> = {
  [TASK_BLOCK]: TASK_ID,
  [DRAWING_BLOCK]: DRAWING_ID,
};

/** A block that has just got its id. Its data still has to be written. */
export interface NewBlock {
  type: string;
  id: string;
  /** The block it was pasted from, if it is a copy. */
  copyOf: string | null;
  /** What came with a drawing from the clipboard. */
  elements: readonly DrawingElement[] | null;
}

interface FoundBlock {
  pos: number;
  type: string;
  id: string | null;
  elements: readonly DrawingElement[] | null;
}

const newBlocksKey = new PluginKey('new-blocks');

/** What `fixBlockIds` made, read from its transaction. */
export function readNewBlocks(transaction: Transaction): readonly NewBlock[] {
  return (transaction.getMeta(newBlocksKey) as readonly NewBlock[] | undefined) ?? [];
}

/**
 * Gives new blocks an id and copies an id of their own. Two tasks with one id would share one
 * date. Null if there is nothing to fix.
 */
export function fixBlockIds(
  transactions: readonly Transaction[],
  before: EditorState,
  after: EditorState,
  newId: () => string,
): Transaction | null {
  const blocks = findBlocks(after.doc);
  const originals = findOriginals(blocks, transactions, before);
  const idsBefore = new Set(findBlocks(before.doc).map(({ id }) => id));
  const fix = after.tr;
  const newBlocks: NewBlock[] = [];
  for (const { pos, type, id, elements } of blocks) {
    if (elements) fix.setNodeAttribute(pos, COPIED_ELEMENTS, null);
    const isOriginal = id !== null && originals.get(id) === pos;
    // A block with an id from another note brings its data with it. One that moved has it here.
    if (isOriginal && (!elements || idsBefore.has(id))) continue;
    const block = { type, id: newId(), copyOf: id, elements };
    newBlocks.push(block);
    const attribute = ID_ATTRIBUTES[type];
    if (attribute) fix.setNodeAttribute(pos, attribute, block.id);
  }
  return fix.docChanged ? fix.setMeta(newBlocksKey, newBlocks) : null;
}

/** Which block keeps an id: the one that had it before, or the first one if that is gone. */
function findOriginals(
  blocks: readonly FoundBlock[],
  transactions: readonly Transaction[],
  before: EditorState,
): Map<string, number> {
  const originals = new Map<string, number>();
  const taken = new Set<string>();
  let hasCopies = false;
  for (const { id, pos } of blocks) {
    if (!id) continue;
    hasCopies ||= taken.has(id);
    taken.add(id);
    if (!originals.has(id)) originals.set(id, pos);
  }
  if (!hasCopies) return originals;

  const mapping = new Mapping(transactions.flatMap(({ mapping: { maps } }) => maps));
  for (const { id, pos } of findBlocks(before.doc)) {
    const now = mapping.mapResult(pos);
    const isStillThere = blocks.some((block) => block.id === id && block.pos === now.pos);
    if (id && !now.deletedAfter && isStillThere) originals.set(id, now.pos);
  }
  return originals;
}

function findBlocks(doc: Node): FoundBlock[] {
  const blocks: FoundBlock[] = [];
  doc.descendants((node, pos) => {
    const attribute = ID_ATTRIBUTES[node.type.name];
    if (attribute) {
      blocks.push({
        pos,
        type: node.type.name,
        id: node.attrs[attribute] as string | null,
        elements: (node.attrs[COPIED_ELEMENTS] as DrawingElement[] | null | undefined) ?? null,
      });
    }
    return !node.isTextblock;
  });
  return blocks;
}
