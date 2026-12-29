import type { Editor } from '@tiptap/core';
import { ArrowDown, ArrowUp, CopyPlus, Trash2, type LucideIcon } from 'lucide-react';
import { MenuItem } from '../../../design/Menu';
import { canRun, runBlockAction, type BlockAction, type FoundBlock } from './block-actions';

const ITEMS: readonly { action: BlockAction; name: string; Icon: LucideIcon }[] = [
  { action: 'move-up', name: 'Move up', Icon: ArrowUp },
  { action: 'move-down', name: 'Move down', Icon: ArrowDown },
  { action: 'duplicate', name: 'Duplicate', Icon: CopyPlus },
  { action: 'delete', name: 'Delete block', Icon: Trash2 },
];

interface BlockActionItemsProps {
  editor: Editor;
  /** Asked again when an item is chosen, because someone else may have edited since. */
  findBlock: () => FoundBlock | null;
}

export function BlockActionItems({ editor, findBlock }: BlockActionItemsProps) {
  const block = findBlock();
  return ITEMS.map(({ action, name, Icon }) => (
    <MenuItem
      key={action}
      icon={<Icon size={18} />}
      danger={action === 'delete'}
      isDisabled={!block || !canRun(action, editor.state, block)}
      onAction={() => {
        const found = findBlock();
        if (found) runBlockAction(editor, action, found);
      }}
    >
      {name}
    </MenuItem>
  ));
}
