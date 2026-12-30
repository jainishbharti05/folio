import type { ChainedCommands, Editor } from '@tiptap/core';
import {
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  List,
  ListCollapse,
  ListOrdered,
  ListTodo,
  MessageSquareText,
  Minus,
  PenLine,
  Pilcrow,
  SquareCode,
  Table2,
  TextQuote,
  type LucideIcon,
} from 'lucide-react';

/** A kind of block that the toolbar, the / menu and the block handle can make. */
export interface BlockKind {
  id: string;
  name: string;
  Icon: LucideIcon;
  /** What to type for it at the start of a line. */
  typing?: string;
  /** Other words people may look for in the / menu. */
  keywords: string;
  isActive: (editor: Editor) => boolean;
  /** Turns the current block into this kind. Only called when it isn't one already. */
  apply: (chain: ChainedCommands, editor: Editor) => ChainedCommands;
}

function heading(level: 1 | 2 | 3, Icon: LucideIcon): BlockKind {
  return {
    id: `heading-${level}`,
    name: `Heading ${level}`,
    Icon,
    typing: '#'.repeat(level),
    keywords: `h${level} title section`,
    isActive: (editor) => editor.isActive('heading', { level }),
    apply: (chain) => chain.setHeading({ level }),
  };
}

const TEXT: BlockKind = {
  id: 'text',
  name: 'Text',
  Icon: Pilcrow,
  keywords: 'paragraph plain',
  isActive: (editor) =>
    editor.isActive('paragraph') &&
    !editor.isActive('table') &&
    !editor.isActive('listItem') &&
    !editor.isActive('taskItem') &&
    !editor.isActive('blockquote'),
  apply: (chain, editor) => {
    if (editor.isActive('bulletList')) return chain.toggleBulletList();
    if (editor.isActive('orderedList')) return chain.toggleOrderedList();
    if (editor.isActive('taskList')) return chain.toggleTaskList();
    if (editor.isActive('blockquote')) return chain.unsetBlockquote();
    return chain.setParagraph();
  },
};

export const BLOCK_KINDS: readonly BlockKind[] = [
  TEXT,
  heading(1, Heading1),
  heading(2, Heading2),
  heading(3, Heading3),
  {
    id: 'bulleted-list',
    name: 'Bulleted list',
    Icon: List,
    typing: '-',
    keywords: 'bullets points unordered',
    isActive: (editor) => editor.isActive('bulletList'),
    apply: (chain) => chain.toggleBulletList(),
  },
  {
    id: 'numbered-list',
    name: 'Numbered list',
    Icon: ListOrdered,
    typing: '1.',
    keywords: 'numbers ordered steps',
    isActive: (editor) => editor.isActive('orderedList'),
    apply: (chain) => chain.toggleOrderedList(),
  },
  {
    id: 'task',
    name: 'Task',
    Icon: ListTodo,
    typing: '[]',
    keywords: 'todo checkbox checklist due reminder',
    isActive: (editor) => editor.isActive('taskList'),
    apply: (chain) => chain.toggleTaskList(),
  },
  {
    id: 'quote',
    name: 'Quote',
    Icon: TextQuote,
    typing: '>',
    keywords: 'citation blockquote',
    isActive: (editor) => editor.isActive('blockquote'),
    apply: (chain) => chain.setBlockquote(),
  },
  {
    id: 'callout',
    name: 'Callout',
    Icon: MessageSquareText,
    keywords: 'box tip warning info',
    isActive: (editor) => editor.isActive('callout'),
    apply: (chain) => chain.toggleCallout(),
  },
  {
    id: 'toggle',
    name: 'Toggle',
    Icon: ListCollapse,
    keywords: 'fold collapse hide details',
    isActive: (editor) => editor.isActive('details'),
    apply: (chain) => chain.setDetails(),
  },
  {
    id: 'code',
    name: 'Code',
    Icon: SquareCode,
    typing: '```',
    keywords: 'program snippet',
    isActive: (editor) => editor.isActive('codeBlock'),
    apply: (chain) => chain.setCodeBlock(),
  },
  {
    id: 'table',
    name: 'Table',
    Icon: Table2,
    keywords: 'grid rows columns cells',
    isActive: (editor) => editor.isActive('table'),
    apply: (chain) => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
  },
  {
    id: 'image',
    name: 'Image',
    Icon: ImageIcon,
    keywords: 'photo picture upload',
    isActive: (editor) => editor.isActive('image'),
    apply: (chain) => chain.chooseImages(),
  },
  {
    id: 'drawing',
    name: 'Drawing',
    Icon: PenLine,
    keywords: 'sketch canvas diagram shapes whiteboard',
    isActive: (editor) => editor.isActive('drawing'),
    apply: (chain) => chain.insertDrawing(),
  },
  {
    id: 'divider',
    name: 'Divider',
    Icon: Minus,
    typing: '---',
    keywords: 'line separator rule',
    isActive: () => false,
    apply: (chain) => chain.setHorizontalRule(),
  },
];

/** Kinds that are only inserted. Text can turn into the others. */
const ONLY_INSERTED = new Set(['divider', 'drawing', 'image', 'table']);
export const TURN_INTO = BLOCK_KINDS.filter(({ id }) => !ONLY_INSERTED.has(id));

/** The most specific kind at the cursor, for the label in the toolbar. */
export function currentKind(editor: Editor): BlockKind {
  return BLOCK_KINDS.find((kind) => kind.isActive(editor)) ?? TEXT;
}

export function findKind(id: string): BlockKind | undefined {
  return BLOCK_KINDS.find((kind) => kind.id === id);
}

/** Kinds with a word that starts with what was typed. */
export function searchKinds(query: string): BlockKind[] {
  const wanted = query.toLowerCase();
  return BLOCK_KINDS.filter(({ name, keywords }) =>
    `${name} ${keywords}`
      .toLowerCase()
      .split(' ')
      .some((word) => word.startsWith(wanted)),
  );
}

/** `chain` lets the / menu delete the typed text in the same step, so Undo takes back both. */
export function applyKind(kind: BlockKind, editor: Editor, chain = editor.chain().focus()): void {
  if (kind.isActive(editor)) chain.run();
  else kind.apply(chain, editor).run();
  if (kind.id === 'toggle') openToggleAtCursor(editor);
}

/** New toggles start closed, which would hide the text that was just put inside. */
function openToggleAtCursor(editor: Editor): void {
  const { node } = editor.view.domAtPos(editor.state.selection.from);
  const element = node instanceof Element ? node : node.parentElement;
  const toggle = element?.closest('[data-type="details"]:not(.is-open)');
  toggle?.querySelector<HTMLButtonElement>(':scope > button')?.click();
}
