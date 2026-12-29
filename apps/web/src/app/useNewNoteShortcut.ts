import { useEffect } from 'react';
import { useCreateNote } from '../data/useCreateNote';

/** Ctrl or Cmd with Alt and N. Reads the physical key, because Alt changes the letter on a Mac. */
export function useNewNoteShortcut(): void {
  const createNote = useCreateNote();
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.code !== 'KeyN') return;
      event.preventDefault();
      void createNote();
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [createNote]);
}
