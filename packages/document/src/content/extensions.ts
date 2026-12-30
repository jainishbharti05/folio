import type { Extensions, NodeViewRenderer } from '@tiptap/core';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
import TextAlign from '@tiptap/extension-text-align';
import StarterKit from '@tiptap/starter-kit';
import { Callout } from './callout';
import { highlighter } from './code-languages';
import { Drawing } from './drawing';
import { Image } from './image';
import { ColoredText, Highlight } from './marks';
import { createTable, TABLE_PARTS } from './table';
import { Task, TaskList } from './task';

/** Blocks that an app may draw with its own controls. The stored content stays the same. */
export interface BlockViews {
  callout?: NodeViewRenderer;
  codeBlock?: NodeViewRenderer;
  drawing?: NodeViewRenderer;
  image?: NodeViewRenderer;
  table?: NodeViewRenderer;
  task?: NodeViewRenderer;
}

/** Alignment is in the toolbar only: its usual shortcuts reload the page in some browsers. */
const Alignment = TextAlign.extend({ addKeyboardShortcuts: () => ({}) });

/** The blocks and marks a page may contain. Adding one means raising SCHEMA_VERSION. */
export function contentExtensions(views: BlockViews = {}): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, defaultProtocol: 'https' },
      codeBlock: false,
      // Yjs keeps its own history, which leaves other people's edits alone.
      undoRedo: false,
    }),
    Highlight,
    ColoredText,
    Alignment.configure({ types: ['heading', 'paragraph'], alignments: ['center', 'right'] }),
    withView(Callout, views.callout),
    TaskList,
    withView(Task, views.task).configure({ nested: true }),
    // Whether a toggle is open is up to each reader, so it is not stored.
    Details.configure({
      renderToggleButton: ({ element, isOpen }) => {
        element.setAttribute('aria-label', 'Text in this toggle');
        element.setAttribute('aria-expanded', String(isOpen));
      },
    }),
    DetailsSummary,
    DetailsContent,
    withView(Drawing, views.drawing),
    withView(Image, views.image),
    createTable(views.table),
    ...TABLE_PARTS,
    withView(CodeBlockLowlight, views.codeBlock).configure({
      lowlight: highlighter,
      defaultLanguage: 'plaintext',
      enableTabIndentation: true,
    }),
  ];
}

function withView<Block extends typeof Callout | typeof CodeBlockLowlight | typeof Task>(
  block: Block,
  view: NodeViewRenderer | undefined,
): Block {
  return view ? (block.extend({ addNodeView: () => view }) as Block) : block;
}
