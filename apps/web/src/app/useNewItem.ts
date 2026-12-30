import { useLocation } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useBlogDialogs } from '../blog/BlogDialogs';
import { canEdit } from '../data/access';
import { useCreateNote } from '../data/useCreateNote';
import { useTeams } from '../data/workspaces';
import { useTaskDialog } from '../tasks/TaskDialogProvider';

export interface NewItem {
  label: string;
  create: () => void;
}

/** What + makes in the section that is open. A new section with things to make adds a case. */
export function useNewItem(): NewItem {
  const pathname = useLocation({ select: (location) => location.pathname });
  const [, section, id] = pathname.split('/');
  const team = useTeams().find((candidate) => candidate.id === id);
  const createNote = useCreateNote();
  const openTaskDialog = useTaskDialog();
  const { startPost } = useBlogDialogs();
  const newNote = { label: 'New note', create: () => void createNote() };
  switch (section) {
    case 'tasks':
      return { label: 'New task', create: () => openTaskDialog({ type: 'task' }) };
    case 'reminders':
      return { label: 'New reminder', create: () => openTaskDialog({ type: 'reminder' }) };
    case 'blog':
      return { label: 'New post', create: startPost };
    case 'teams':
      if (!team || !canEdit(team)) return newNote;
      return {
        label: `New note in ${team.name}`,
        create: () => void createNote({ workspaceId: team.id }),
      };
    default:
      return newNote;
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
