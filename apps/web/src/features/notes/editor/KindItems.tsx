import type { Editor } from '@tiptap/core';
import { MenuItem } from '../../../design/Menu';
import { applyKind, type BlockKind } from './blocks';

interface KindItemsProps {
  editor: Editor;
  kinds: readonly BlockKind[];
  /** Runs before the change, for example to select another block. */
  before?: () => void;
}

export function KindItems({ editor, kinds, before }: KindItemsProps) {
  return kinds.map((kind) => (
    <MenuItem
      key={kind.id}
      icon={<kind.Icon size={18} />}
      current={!before && kind.isActive(editor)}
      onAction={() => {
        before?.();
        applyKind(kind, editor);
      }}
    >
      {kind.name}
    </MenuItem>
  ));
}
