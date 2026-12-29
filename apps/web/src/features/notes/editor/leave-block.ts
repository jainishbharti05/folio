import type { Editor } from '@tiptap/core';

/** Goes on writing below a block that has its own controls. */
export function goOnBelow(editor: Editor, end: number): void {
  // `focus()` waits for the next frame, and a letter typed before it would go to the old place.
  editor.view.focus();
  // A note may end with the block. Then there has to be a line to go on in.
  if (end >= editor.state.doc.content.size) {
    editor.chain().insertContentAt(end, { type: 'paragraph' }).focus('end').run();
  } else editor.commands.focus(end + 1);
}
