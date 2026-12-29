import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useCreateNote } from '../data/useCreateNote';
import { useTaskDialog } from '../tasks/TaskDialogProvider';

export interface NewItem {
  label: string;
  create: () => void;
}

/** What + makes in the section that is open. A new section with things to make adds a case. */
export function useNewItem(): NewItem {
  const section = useLocation({ select: ({ pathname }) => pathname.split('/')[1] });
  const createNote = useCreateNote();
  const openTaskDialog = useTaskDialog();
  switch (section) {
    case 'tasks':
      return { label: 'New task', create: () => openTaskDialog({ type: 'task' }) };
    case 'reminders':
      return { label: 'New reminder', create: () => openTaskDialog({ type: 'reminder' }) };
    default:
      return { label: 'New note', create: () => void createNote() };
  }
}

/** Ctrl or Cmd with Alt and N. Reads the physical key, because Alt changes the letter on a Mac. */
export function useNewItemShortcut(): void {
  const { create } = useNewItem();
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.altKey || event.code !== 'KeyN') return;
      event.preventDefault();
      create();
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  });
}
