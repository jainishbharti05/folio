import type { Page } from '@folio/sync-client';
import { useCallback } from 'react';
import { useNotice } from '../design/Notice';
import { useNotes } from './NotesProvider';
import { pageTitle } from './page-title';

/** Deletes a page and what is inside it. Undo is better than a question, because it is never in the way. */
export function useRemovePage(): (page: Page) => Promise<void> {
  const { list } = useNotes();
  const showNotice = useNotice();
  return useCallback(
    async (page) => {
      await list.delete(page.id);
      showNotice({
        text: `Deleted "${pageTitle(page)}"`,
        action: { label: 'Undo', run: () => void list.restore(page.id) },
      });
    },
    [list, showNotice],
  );
}
