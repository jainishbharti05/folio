import { contentExtensions, getBody } from '@folio/document';
import type { OpenDocument } from '@folio/sync-client';
import Collaboration from '@tiptap/extension-collaboration';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';
import { useState } from 'react';
import { NoteUnavailable } from '../NoteUnavailable';
import './note-text.css';

/** Edits go to the Yjs document at once. Saving happens behind it and never holds up typing. */
export function NoteEditor({ document }: { document: OpenDocument }) {
  const [unknownContent, setUnknownContent] = useState(false);
  const editor = useEditor({
    extensions: [
      ...contentExtensions(),
      Collaboration.configure({ fragment: getBody(document.doc) }),
      Placeholder.configure({ placeholder: 'Write something' }),
    ],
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
      },
    },
  });

  if (unknownContent) return <NoteUnavailable reason="newer-version" />;
  return <EditorContent editor={editor} />;
}
