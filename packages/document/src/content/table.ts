import type { NodeViewRenderer, RawCommands } from '@tiptap/core';
import {
  Table as TiptapTable,
  TableCell as TiptapCell,
  TableHeader as TiptapHeader,
  TableRow,
} from '@tiptap/extension-table';
import { Plugin, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { CellSelection, fixTables, isInTable, selectedRect, TableMap } from '@tiptap/pm/tables';

/** Commands that count rows and columns, and so need a table without gaps. */
const SHAPE_COMMANDS = [
  'addRowBefore',
  'addRowAfter',
  'addColumnBefore',
  'addColumnAfter',
  'deleteRow',
  'deleteColumn',
  'toggleHeaderRow',
] as const satisfies readonly (keyof RawCommands)[];

/**
 * A table of text. When one person adds a column and another a row at the same time, the new row
 * is a cell short. The library fills such gaps by itself, on every device at once, and each
 * device then fills the gaps that the others' cells made: the table grows for as long as people
 * type. So here a gap stays until someone changes the table's rows or columns, or selects cells.
 */
export function createTable(view?: NodeViewRenderer) {
  // The view belongs here. Extending the result again would run every override below twice.
  return TiptapTable.extend({
    ...(view && { addNodeView: () => view }),

    // The outer box holds the "not synced yet" mark, which the scrolling one would cut off.
    renderHTML() {
      return [
        'div',
        { class: 'table' },
        ['div', { class: 'table-scroll' }, ['table', ['tbody', 0]]],
      ];
    },

    addCommands() {
      const commands = this.parent?.() ?? {};
      const withoutGaps = SHAPE_COMMANDS.map((name) => {
        const command: RawCommands[typeof name] = () => (props) => {
          props.commands.fixTables();
          const { tr, dispatch } = props;
          const place = dispatch && name.startsWith('delete') ? cursorPlace(props.state) : null;
          const isDone = commands[name]?.()(props) ?? false;
          if (isDone && place) putCursorIn(tr, place);
          return isDone;
        };
        return [name, command];
      });
      return { ...commands, ...(Object.fromEntries(withoutGaps) as Partial<RawCommands>) };
    },

    addProseMirrorPlugins() {
      return (this.parent?.() ?? []).map(fillGapsOnlyWhenSelecting);
    },
  });
}

interface CellPlace {
  tablePos: number;
  row: number;
  column: number;
}

function cursorPlace(state: EditorState): CellPlace | null {
  if (!isInTable(state)) return null;
  const { tableStart, top, left } = selectedRect(state);
  return { tablePos: tableStart - 1, row: top, column: left };
}

/**
 * After a deletion, the library leaves the cursor in whichever cell comes next. Someone who
 * deletes a row and then a column would lose the wrong column.
 */
function putCursorIn(tr: Transaction, { tablePos, row, column }: CellPlace): void {
  const table = tr.doc.nodeAt(tablePos);
  if (table?.type.name !== 'table') return;
  const map = TableMap.get(table);
  const cell = map.map[Math.min(row, map.height - 1) * map.width + Math.min(column, map.width - 1)];
  if (cell === undefined) return;
  tr.setSelection(TextSelection.near(tr.doc.resolve(tablePos + 1 + cell + 1)));
}

function fillGapsOnlyWhenSelecting(plugin: Plugin): Plugin {
  const { appendTransaction } = plugin.spec;
  if (!appendTransaction) return plugin;
  return new Plugin({
    ...plugin.spec,
    appendTransaction(transactions, _before, state) {
      const isSelecting =
        state.selection instanceof CellSelection && !transactions.some((tr) => tr.docChanged);
      const filled = isSelecting ? fixTables(state) : undefined;
      // It fills gaps in what changed, so with nothing changed it only tidies the selection.
      return filled ?? appendTransaction.call(plugin, transactions, state, state);
    },
  });
}

const BLOCKS =
  'p, div, li, ul, ol, dl, dt, dd, h1, h2, h3, h4, h5, h6, blockquote, pre, details, summary, table, tbody, tr, td, th';

/**
 * The content of a pasted cell as lines of text. A list would otherwise be taken out of the
 * table and put below it.
 */
function toLines(cell: Node): HTMLElement {
  const lines = (cell as HTMLElement).cloneNode(false) as HTMLElement;
  let line: HTMLElement | null = null;
  const add = (parent: Node) => {
    for (const node of [...parent.childNodes]) {
      if (node instanceof Element && node.matches(BLOCKS)) {
        line = null;
        add(node);
        line = null;
      } else if (line || node.textContent?.trim()) {
        line ??= lines.appendChild(lines.ownerDocument.createElement('p'));
        line.append(node.cloneNode(true));
      }
    }
  };
  add(cell);
  return lines;
}

/** Text only. Lists, tasks and tables inside a cell are more than a small table needs. */
const content = 'paragraph+';

export const TABLE_PARTS = [
  TableRow,
  TiptapCell.extend({
    content,
    parseHTML: () => [{ tag: 'td', contentElement: toLines }],
  }),
  TiptapHeader.extend({
    content,
    parseHTML: () => [{ tag: 'th', contentElement: toLines }],
  }),
];
