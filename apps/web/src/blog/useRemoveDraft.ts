import { blogApi } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { useNotice } from '../design/Notice';

/** Takes a note out of the drafts. The note itself stays, so this needs no question first. */
export function useRemoveDraft(): (pageId: string) => Promise<void> {
  const { sync } = useNotes();
  const showNotice = useNotice();
  return async (pageId) => {
    try {
      await blogApi.unpublish(pageId);
      sync.retryNow();
      showNotice({ text: 'Removed from drafts. The note is still in your notes.' });
    } catch {
      showNotice({ text: "The server didn't answer, so it is still a draft." });
    }
  };
}
