import { useEffect } from 'react';

/** What was changed in the open page, for undoing it. */
export interface History {
  undo: () => void;
  redo: () => void;
  /** Runs a change to the title, so that it can be undone. */
  write: (change: () => void) => void;
  /** Ends the current step. What comes next is undone on its own. */
  endStep: () => void;
}

type Direction = 'undo' | 'redo';

interface Key {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/** Ctrl or Cmd with Z undoes, with Shift and Z or with Y it does it again. */
export function readUndoKey({ key, shiftKey, ctrlKey, metaKey, altKey }: Key): Direction | null {
  if (altKey || !(ctrlKey || metaKey)) return null;
  const letter = key.toLowerCase();
  if (letter === 'z') return shiftKey ? 'redo' : 'undo';
  return letter === 'y' && !shiftKey ? 'redo' : null;
}

/** These undo what was typed in them on their own, like the text of the note does. */
const OWN_UNDO = [
  'textarea',
  'select',
  'input:not([type=checkbox], [type=radio], [type=range], [type=button])',
  '[role=dialog]',
  '[role=alertdialog]',
  '[role=menu]',
  '[role=listbox]',
  '[role=application]',
  '.drawing[data-active=true]',
].join();

function undoesItself(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  // The editor hears keys in its text, but not those in the buttons and tick boxes between it.
  return target.matches('[contenteditable=true]') || target.closest(OWN_UNDO) !== null;
}

/**
 * Undo wherever the focus is while a page is open. After a click on a tick box, a date or a tool,
 * it is not in the text any more, but people still expect undo to work.
 */
export function useUndoKeys({ undo, redo }: Pick<History, 'undo' | 'redo'>): void {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const direction = readUndoKey(event);
      if (!direction || undoesItself(event.target)) return;
      event.preventDefault();
      // The tools of a drawing listen for the same keys, and would undo a second step.
      event.stopPropagation();
      if (direction === 'undo') undo();
      else redo();
    };
    // Before the controls, because some of them keep the keys they hear to themselves.
    document.addEventListener('keydown', press, { capture: true });
    return () => document.removeEventListener('keydown', press, { capture: true });
  }, [undo, redo]);
}
