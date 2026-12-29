import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import DragHandle from '@tiptap/extension-drag-handle-react';
import { Baseline, GripVertical, Highlighter, Repeat2 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { MenuAt, Submenu } from '../../../design/Menu';
import type { FoundBlock } from './block-actions';
import { BlockActionItems } from './BlockActionItems';
import styles from './BlockHandle.module.css';
import { BLOCK_KINDS } from './blocks';
import { HighlightItems, TextColorItems } from './ColorItems';
import { KindItems } from './KindItems';

const TURN_INTO = BLOCK_KINDS.filter(({ id }) => id !== 'divider');

/**
 * Appears beside the block under the mouse. Drag it to move the block, click it for a menu.
 * It is hidden from screen readers and the Tab key: the toolbar and Alt + arrows do the same.
 */
export function BlockHandle({ editor }: { editor: Editor }) {
  const grip = useRef<HTMLDivElement>(null);
  const hovered = useRef(-1);
  const [isOpen, setIsOpen] = useState(false);

  // The library reports -1 when it hides the handle, which can happen just as the menu opens.
  // The menu still belongs to the block the handle was last beside.
  const rememberBlock = useCallback(({ pos }: { pos: number }) => {
    if (pos >= 0) hovered.current = pos;
  }, []);
  const findBlock = (): FoundBlock | null => {
    const node = hovered.current < 0 ? null : editor.state.doc.nodeAt(hovered.current);
    return node && { node, pos: hovered.current };
  };
  const setMenu = (open: boolean) => {
    // Keeps the handle in place while the mouse is over the menu.
    editor.commands.setMeta('lockDragHandle', open);
    setIsOpen(open);
  };
  const close = () => setMenu(false);
  const selectBlock = () => {
    const block = findBlock();
    if (!block || block.node.isAtom) return;
    const { doc } = editor.state;
    const start = TextSelection.near(doc.resolve(block.pos + 1));
    const end = TextSelection.near(doc.resolve(block.pos + block.node.nodeSize - 1), -1);
    editor.commands.setTextSelection({ from: start.from, to: end.to });
  };

  /** A block left selected would bring up the selection menu, on top of the handle above it. */
  const finish = () => {
    editor.commands.setTextSelection(editor.state.selection.to);
    close();
  };

  return (
    <>
      <DragHandle
        editor={editor}
        nested
        onNodeChange={rememberBlock}
        className={styles.handle ?? ''}
      >
        <div ref={grip} aria-hidden className={styles.grip} onClick={() => setMenu(true)}>
          <GripVertical size={18} />
        </div>
      </DragHandle>
      <MenuAt anchor={grip} isOpen={isOpen} onClose={close} label="This block">
        <Submenu icon={<Repeat2 size={18} />} label="Turn into" onAction={finish}>
          <KindItems editor={editor} kinds={TURN_INTO} before={selectBlock} />
        </Submenu>
        <Submenu icon={<Highlighter size={18} />} label="Highlight" onAction={finish}>
          <HighlightItems editor={editor} before={selectBlock} />
        </Submenu>
        <Submenu icon={<Baseline size={18} />} label="Text colour" onAction={finish}>
          <TextColorItems editor={editor} before={selectBlock} />
        </Submenu>
        <BlockActionItems editor={editor} findBlock={findBlock} />
      </MenuAt>
    </>
  );
}
