import type { DeletedPage } from '@folio/sync-client';
import { useNavigate } from '@tanstack/react-router';
import { useNotice } from '../design/Notice';
import { useNotes } from './NotesProvider';
import { pageTitle } from './page-title';

/** Brings a deleted page back, with what was inside it. */
export function useRestorePage(): (page: DeletedPage) => Promise<void> {
  const { list, sync } = useNotes();
  const showNotice = useNotice();
  const navigate = useNavigate();
  return async (page) => {
    const title = pageTitle(page);
    const isHere = await list.restore(page.id);
    if (!isHere && sync.getStatus().connection !== 'online') {
      showNotice({ text: `"${title}" comes back when there is a connection` });
      return;
    }
    const to = page.kind === 'post' ? '/blog/$pageId' : '/notes/$pageId';
    const open = () => void navigate({ to, params: { pageId: page.id } });
    showNotice({ text: `Restored "${title}"`, action: { label: 'Open', run: open } });
  };
}
