import type { DrawingEditor } from './drawing-editor';
import { canHoldText } from './drawing-editor';
import { TOOLS, type ToolId } from './tools';

interface Key {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

const ARROWS: Partial<Record<string, { x: number; y: number }>> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};
const [STEP, LARGE_STEP] = [2, 20];
const MAKES_SOMETHING = new Set<ToolId>(['rect', 'arrow', 'text']);

/** What a key does while the canvas has the focus. False leaves it to the browser. */
export function pressKey(editor: DrawingEditor, event: Key): boolean {
  if (event.altKey) return false;
  return event.ctrlKey || event.metaKey ? pressWithCtrl(editor, event) : pressPlain(editor, event);
}

/** While the focus is on a tool. Arrows, Tab and Enter belong to the tools then. */
export function pressKeyInTools(editor: DrawingEditor, event: Key): boolean {
  if (event.altKey) return false;
  if (event.ctrlKey || event.metaKey) return pressWithCtrl(editor, event);
  return pickTool(editor, event.key);
}

function pressWithCtrl(editor: DrawingEditor, { key, shiftKey }: Key): boolean {
  switch (key.toLowerCase()) {
    case 'z':
      if (shiftKey) editor.redo();
      else editor.undo();
      return true;
    case 'y':
      editor.redo();
      return true;
    case 'a':
      editor.selectAll();
      return true;
    case 'd':
      editor.duplicate();
      return true;
    default:
      return false;
  }
}

function pressPlain(editor: DrawingEditor, { key, shiftKey }: Key): boolean {
  const { selection } = editor.getState();
  const arrow = ARROWS[key];
  if (arrow) {
    const step = shiftKey ? LARGE_STEP : STEP;
    const by = { x: arrow.x * step, y: arrow.y * step };
    if (selection.size > 0) editor.nudge(by);
    else editor.panBy({ x: -by.x * 10, y: -by.y * 10 });
    return true;
  }
  switch (key) {
    // At the last element, Tab goes on to the tools.
    case 'Tab':
      return editor.selectNext(shiftKey ? -1 : 1);
    case 'Enter':
      return pressEnter(editor);
    case 'Delete':
    case 'Backspace':
      editor.remove();
      return true;
    case 'Escape':
      return pressEscape(editor);
    case ']':
      editor.bringToFront();
      return true;
    case '[':
      editor.sendToBack();
      return true;
    case '+':
    case '=':
      editor.zoomIn();
      return true;
    case '-':
      editor.zoomOut();
      return true;
    case '0':
      editor.resetZoom();
      return true;
    case '1':
      editor.showAll();
      return true;
  }
  return pickTool(editor, key);
}

function pickTool(editor: DrawingEditor, key: string): boolean {
  const picked = TOOLS.find((choice) => choice.key === key.toUpperCase());
  if (picked) editor.pickTool(picked.id);
  return picked !== undefined;
}

function pressEnter(editor: DrawingEditor): boolean {
  if (editor.isReadOnly) return false;
  if (MAKES_SOMETHING.has(editor.getState().tool)) {
    editor.placeInMiddle();
    return true;
  }
  const [element, ...others] = editor.selected();
  if (!element || others.length > 0 || !canHoldText(element)) return false;
  editor.startWriting(element.id);
  return true;
}

/** One step back at a time. False when there is nothing left to go back from. */
function pressEscape(editor: DrawingEditor): boolean {
  if (editor.isBusy()) editor.cancel();
  else if (editor.getState().tool !== 'select' && !editor.isReadOnly) editor.pickTool('select');
  else if (editor.getState().selection.size > 0) editor.select([]);
  else return false;
  return true;
}
