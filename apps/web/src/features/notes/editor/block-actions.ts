import type { Editor } from '@tiptap/core';
import type { Node, ResolvedPos } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';

const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);
const LIST_ITEMS = new Set(['listItem', 'taskItem']);
/** Blocks inside these can be moved one by one. */
const HOLDERS = new Set(['doc', 'callout', 'blockquote', 'detailsContent']);

export interface FoundBlock {
  node: Node;
  pos: number;
}

/** The block that contains this position and that people would call "this block". */
export function blockAround($pos: ResolvedPos): FoundBlock | null {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const node = $pos.node(depth);
    const isList = LISTS.has(node.type.name);
    const inHolder = HOLDERS.has($pos.node(depth - 1).type.name);
    if (LIST_ITEMS.has(node.type.name) || (inHolder && !isList)) {
      return { node, pos: $pos.before(depth) };
    }
  }
  return null;
}

/** The block at the cursor, or the selected divider. */
export function currentBlock({ selection, doc }: EditorState): FoundBlock | null {
  const around = blockAround(selection.$from);
  if (around) return around;
  const node = doc.nodeAt(selection.from);
  return node ? { node, pos: selection.from } : null;
}

export type BlockAction = 'move-up' | 'move-down' | 'duplicate' | 'delete';

export function canRun(action: BlockAction, state: EditorState, block: FoundBlock): boolean {
  const $pos = state.doc.resolve(block.pos);
  if (action === 'move-up') return $pos.index() > 0;
  if (action === 'move-down') return $pos.index() < $pos.parent.childCount - 1;
  return true;
}

const ACTIONS: Record<BlockAction, (tr: Transaction, block: FoundBlock) => void> = {
  'move-up': (tr, block) => {
    const before = tr.doc.resolve(block.pos).nodeBefore;
    if (before) move(tr, block, block.pos - before.nodeSize);
  },
  'move-down': (tr, block) => {
    const after = tr.doc.resolve(block.pos + block.node.nodeSize).nodeAfter;
    if (after) move(tr, block, block.pos + after.nodeSize);
  },
  duplicate: (tr, { node, pos }) => {
    tr.insert(pos + node.nodeSize, node);
  },
  delete: (tr, { node, pos }) => {
    let $pos = tr.doc.resolve(pos);
    let [from, to] = [pos, pos + node.nodeSize];
    // A list goes when its last item does.
    while ($pos.parent.childCount === 1 && !HOLDERS.has($pos.parent.type.name)) {
      [from, to] = [$pos.before(), $pos.after()];
      $pos = tr.doc.resolve(from);
    }
    if ($pos.parent.childCount > 1) {
      tr.delete(from, to);
      return;
    }
    // Notes, callouts and quotes can't be empty.
    const paragraph = node.type.schema.nodes['paragraph']?.create();
    if (paragraph) tr.replaceWith(from, to, paragraph);
  },
};

/** Moves a block to a position counted without the block, and keeps the cursor in it. */
function move(tr: Transaction, { node, pos }: FoundBlock, target: number): void {
  const { anchor, head } = tr.selection;
  const inside = anchor > pos && head > pos && head < pos + node.nodeSize;
  tr.delete(pos, pos + node.nodeSize).insert(target, node);
  if (inside) {
    const shift = target - pos;
    tr.setSelection(TextSelection.create(tr.doc, anchor + shift, head + shift));
  }
}

export function runBlockAction(editor: Editor, action: BlockAction, block: FoundBlock): boolean {
  if (!canRun(action, editor.state, block)) return false;
  return editor
    .chain()
    .command(({ tr }) => {
      ACTIONS[action](tr, block);
      return true;
    })
    .focus()
    .run();
}
