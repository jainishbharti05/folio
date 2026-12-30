import { getBody, repairEmptyBlocks } from '@folio/document';
import { contentExtensions } from '@folio/document/content';
import type { OpenDocument } from '@folio/sync-client';
import type { Editor } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import { Placeholder, Selection } from '@tiptap/extensions';
import type { Node } from '@tiptap/pm/model';
import { ReactNodeViewRenderer, useEditor } from '@tiptap/react';
import { useState } from 'react';
import { useNotes } from '../../../data/NotesProvider';
import { useNotice } from '../../../design/Notice';
import { BlockData, NoteDrawings } from './block-data';
import { CalloutView } from './CalloutView';
import { CodeBlockView } from './CodeBlockView';
import { DrawingView } from './DrawingView';
import { ImageView } from './ImageView';
import { Keyboard } from './keyboard';
import { OtherCursors } from './other-cursors';
import { ImageInput, NoteImages } from './note-images';
import { SlashMenuExtension, SlashMenuStore } from './slash-menu';
import { TableView } from './table-view';
import { TaskEditor } from './tasks';
import { TaskView } from './TaskView';
import { UnsentMarks, useUnsentMarks } from './unsent-marks';

interface NoteEditorTools {
  /** Null if the note has content this version doesn't know. The document is left alone. */
  editor: Editor | null;
  slashMenu: SlashMenuStore;
  tasks: TaskEditor;
  drawings: NoteDrawings;
}

interface NoteEditorOptions {
  onLink: () => void;
  onToolbar: () => void;
}

/** Edits go to the Yjs document at once. Saving happens behind it and never holds up typing. */
export function useNoteEditor(
  document: OpenDocument,
  { onLink, onToolbar }: NoteEditorOptions,
): NoteEditorTools {
  const [unknownContent, setUnknownContent] = useState(false);
  const [body] = useState(() => {
    repairEmptyBlocks(getBody(document.doc));
    return getBody(document.doc);
  });
  const { account, images } = useNotes();
  const showNotice = useNotice();
  const [tasks] = useState(
    () => new TaskEditor(document.doc, account.user.id, () => crypto.randomUUID()),
  );
  const [drawings] = useState(() => new NoteDrawings(document.doc));
  const [noteImages] = useState(
    () =>
      new NoteImages({
        images,
        pageId: document.pageId,
        addedBy: account.user.name,
        newId: () => crypto.randomUUID(),
        onProblem: (text) => showNotice({ text }),
      }),
  );
  const [slashMenu] = useState(() => new SlashMenuStore());
  const editor = useEditor({
    extensions: [
      ...contentExtensions({
        callout: ReactNodeViewRenderer(CalloutView),
        codeBlock: ReactNodeViewRenderer(CodeBlockView),
        // The canvas handles its own mouse and keys. Only the handle beside it is the editor's.
        drawing: ReactNodeViewRenderer(DrawingView, { stopEvent: () => true }),
        image: ReactNodeViewRenderer(ImageView, {
          stopEvent: ({ event }) => isInControl(event.target),
        }),
        table: (props) => new TableView(props),
        task: ReactNodeViewRenderer(TaskView, { as: 'li' }),
      }),
      Collaboration.configure({ fragment: body }),
      OtherCursors.configure({ presence: document.presence }),
      Placeholder.configure({ placeholder: ({ node }) => hint(node), includeChildren: true }),
      // Shows what is selected while a menu or the link dialog has the focus.
      Selection,
      SlashMenuExtension.configure({ store: slashMenu }),
      UnsentMarks,
      ImageInput.configure({ noteImages }),
      BlockData.configure({ tasks, drawings }),
      Keyboard.configure({ onLink, onToolbar }),
    ],
    editable: !document.isReadOnly,
    // A second guard behind the version check: never delete blocks this version doesn't know.
    enableContentCheck: true,
    onContentError: ({ disableCollaboration }) => {
      disableCollaboration();
      setUnknownContent(true);
    },
    editorProps: {
      attributes: {
        id: 'note-text',
        class: 'note-text',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Note text',
        // Without a cursor, the keyboard still has to reach the text to scroll it.
        ...(document.isReadOnly && { 'aria-readonly': 'true', tabindex: '0' }),
      },
      handleClick: ({ editable }, _pos, event) => openLinkInNewTab(event, editable),
    },
  });

  useUnsentMarks(unknownContent ? null : editor, document);
  return { editor: unknownContent ? null : editor, slashMenu, tasks, drawings };
}

/** Clicking the image itself selects it. Its fields and buttons take care of themselves. */
function isInControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('input, button, [role="slider"]') !== null;
}

function hint(node: Node): string {
  if (node.type.name === 'heading') return `Heading ${String(node.attrs['level'])}`;
  if (node.type.name === 'detailsSummary') return 'Toggle title';
  if (node.type.name === 'paragraph') return 'Write, or press / to add something';
  return '';
}

/** While writing, a plain click puts the cursor in the link, so opening it takes Ctrl or Cmd. */
function openLinkInNewTab(event: MouseEvent, isWriting: boolean): boolean {
  if (isWriting && !event.ctrlKey && !event.metaKey) return false;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link) return false;
  event.preventDefault();
  window.open(link.href, '_blank', 'noopener,noreferrer');
  return true;
}
