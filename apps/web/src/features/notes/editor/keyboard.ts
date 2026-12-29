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
      Enter: () => goFromTitleToEmptyText(this.editor) || addTaskAbove(this.editor),
      'Mod-Enter': () => clickInTask(this.editor, '.task-check input'),
      'Mod-.': () => clickInTask(this.editor, '.task-due button'),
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

/**
 * Enter at the start of a task splits it, and the empty half above would keep the id and with it
 * the due date. An empty task goes in above instead, and the text keeps its date.
 */
function addTaskAbove(editor: Editor): boolean {
  const { selection } = editor.state;
  const { $from } = selection;
  const isStartOfTask =
    selection.empty &&
    $from.parentOffset === 0 &&
    $from.parent.content.size > 0 &&
    $from.depth > 1 &&
    $from.node(-1).type.name === 'taskItem' &&
    $from.index(-1) === 0;
  if (!isStartOfTask) return false;
  const empty = $from.node(-1).type.createAndFill();
  if (!empty) return false;
  return editor
    .chain()
    .command(({ tr }) => Boolean(tr.insert($from.before(-1), empty)))
    .scrollIntoView()
    .run();
}

/** Uses the task's own control, so the keyboard and the mouse do the same thing. */
function clickInTask(editor: Editor, control: string): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    if ($from.node(depth).type.name !== 'taskItem') continue;
    const task = editor.view.nodeDOM($from.before(depth));
    if (task instanceof Element)
      task.querySelector<HTMLElement>(`:scope > .task > ${control}`)?.click();
    return true;
  }
  return false;
}
