import { useEffect, useState } from 'react';

const STORAGE_KEY = 'folio-note-list';

/** Ctrl or Cmd with backslash hides the list for a wider note, and remembers the choice. */
export function useNoteListVisible(): boolean {
  const [visible, setVisible] = useState(() => localStorage.getItem(STORAGE_KEY) !== 'hidden');

  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== '\\') return;
      event.preventDefault();
      setVisible((current) => !current);
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, []);

  useEffect(() => localStorage.setItem(STORAGE_KEY, visible ? 'visible' : 'hidden'), [visible]);

  return visible;
}
