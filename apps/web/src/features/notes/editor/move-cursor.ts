import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';

/**
 * Puts the cursor into the text at `position`, or as near as text can be. Tiptap's own `focus`
 * waits for the next frame. On a busy computer that is late: letters go to the old place, or the
 * note takes the keyboard back from where the person went meanwhile.
 */
export function moveCursorTo(editor: Editor, position: number): void {
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(Selection.near(state.doc.resolve(position))));
  view.focus();
  editor.commands.scrollIntoView();
}

/** Goes on writing below a block that has its own controls. */
export function goOnBelow(editor: Editor, end: number): void {
  // A note may end with the block. Then there has to be a line to go on in.
  if (end >= editor.state.doc.content.size) {
    editor.commands.insertContentAt(end, { type: 'paragraph' });
  }
  moveCursorTo(editor, end);
}
