import type { Editor } from '@tiptap/core';
import {
  BetweenHorizontalEnd,
  BetweenHorizontalStart,
  BetweenVerticalEnd,
  BetweenVerticalStart,
  TableProperties,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { MenuItem } from '../../../design/Menu';

type TableCommand =
  | 'addRowBefore'
  | 'addRowAfter'
  | 'addColumnBefore'
  | 'addColumnAfter'
  | 'toggleHeaderRow'
  | 'deleteRow'
  | 'deleteColumn'
  | 'deleteTable';

const ITEMS: readonly { command: TableCommand; name: string; Icon: LucideIcon }[] = [
  { command: 'addRowBefore', name: 'Add row above', Icon: BetweenHorizontalEnd },
  { command: 'addRowAfter', name: 'Add row below', Icon: BetweenHorizontalStart },
  { command: 'addColumnBefore', name: 'Add column before', Icon: BetweenVerticalEnd },
  { command: 'addColumnAfter', name: 'Add column after', Icon: BetweenVerticalStart },
  { command: 'toggleHeaderRow', name: 'Header row', Icon: TableProperties },
  { command: 'deleteRow', name: 'Delete row', Icon: Trash2 },
  { command: 'deleteColumn', name: 'Delete column', Icon: Trash2 },
  { command: 'deleteTable', name: 'Delete table', Icon: Trash2 },
];

/** The menu for the rows and columns around the cursor. */
export function TableItems({ editor }: { editor: Editor }) {
  return ITEMS.map(({ command, name, Icon }) => (
    <MenuItem
      key={command}
      icon={<Icon size={18} />}
      current={command === 'toggleHeaderRow' && hasHeaderRow(editor)}
      danger={command.startsWith('delete')}
      // The last row or column goes only with the whole table.
      isDisabled={!editor.can()[command]()}
      onAction={() => editor.chain().focus()[command]().run()}
    >
      {name}
    </MenuItem>
  ));
}

function hasHeaderRow({ state }: Editor): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name !== 'table') continue;
    return node.firstChild?.firstChild?.type.name === 'tableHeader';
  }
  return false;
}
