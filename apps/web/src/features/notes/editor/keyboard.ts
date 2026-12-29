import { Extension, type Editor } from '@tiptap/core';
import { currentBlock, runBlockAction, type BlockAction } from './block-actions';

interface KeyboardOptions {
  onLink: () => void;
  onToolbar: () => void;
}

/** Shortcuts that belong to the app's own controls. Tiptap brings those for each mark and block. */
export const Keyboard = Extension.create<KeyboardOptions>({
  name: 'folioKeyboard',
  // Before the toggle's own keys.
  priority: 1000,

  addKeyboardShortcuts() {
    const run = (action: BlockAction) => () => {
      const block = currentBlock(this.editor.state);
      if (block) runBlockAction(this.editor, action, block);
      // Handled even at the top and bottom, where the browser would jump to another line.
      return true;
    };
    return {
      Enter: () => goFromTitleToEmptyText(this.editor),
      'Alt-ArrowUp': run('move-up'),
      'Alt-ArrowDown': run('move-down'),
      'Mod-k': () => {
        this.options.onLink();
        return true;
      },
      'Alt-F10': () => {
        this.options.onToolbar();
        return true;
      },
    };
  },
});

/**
 * A new toggle has an empty line inside. Tiptap's Enter would add a second one above it, and the
 * leftover line would then keep Enter at the end from leaving the toggle.
 */
function goFromTitleToEmptyText(editor: Editor): boolean {
  const { selection, doc } = editor.state;
  const { $from } = selection;
  if (!selection.empty || $from.parent.type.name !== 'detailsSummary') return false;
  const toggle = editor.view.nodeDOM($from.before(-1));
  const isOpen = toggle instanceof Element && toggle.classList.contains('is-open');
  const firstLine = $from.after() + 1;
  const node = doc.nodeAt(firstLine);
  if (!isOpen || node?.type.name !== 'paragraph' || node.content.size > 0) return false;
  return editor.commands.setTextSelection(firstLine + 1);
}
