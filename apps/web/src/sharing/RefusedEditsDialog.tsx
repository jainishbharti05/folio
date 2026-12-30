import type { RefusedPage } from '@folio/sync-client';
import { useNavigate } from '@tanstack/react-router';
import { useNotes, useRefusedPages } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { useNotice } from '../design/Notice';
import styles from './Sharing.module.css';

/**
 * Edits that the server refused, one note at a time. It stays until it is answered, because
 * these edits are nowhere else.
 */
export function RefusedEditsDialog() {
  const [page] = useRefusedPages();
  const { refused } = useNotes();
  const navigate = useNavigate();
  const showNotice = useNotice();
  if (!page) return null;

  const keep = async () => {
    const pageId = await refused.keep(page.id);
    if (!pageId) return;
    showNotice({
      text: `Saved "${pageTitle(page)}" in My notes.`,
      action: {
        label: 'Open',
        run: () => void navigate({ to: '/notes/$pageId', params: { pageId } }),
      },
    });
  };
  const failed = () => showNotice({ text: "Couldn't do that. Your edits are still here." });

  return (
    <Dialog
      key={page.id}
      title="Some of your edits weren't added"
      isOpen
      mustAnswer
      onClose={() => undefined}
      actions={
        <>
          <Button look="danger" onPress={() => void refused.discard(page.id).catch(failed)}>
            Discard
          </Button>
          <Button look="main" onPress={() => void keep().catch(failed)}>
            Save as my own note
          </Button>
        </>
      }
    >
      <p>{whatHappened(page)}</p>
      {page.missingImages > 0 && (
        <p className={styles.hint}>
          {page.missingImages === 1 ? '1 image is' : `${page.missingImages} images are`} not on this
          device and would be missing in your own note.
        </p>
      )}
    </Dialog>
  );
}

function whatHappened(page: RefusedPage): string {
  const title = pageTitle(page);
  const { editedBlocks, canStillRead } = page;
  const edits =
    editedBlocks === 0
      ? 'changes'
      : editedBlocks === 1
        ? '1 edited block'
        : `${editedBlocks} edited blocks`;
  const were = editedBlocks === 1 ? "wasn't" : "weren't";
  return canStillRead
    ? `You can only view "${title}" now. Your ${edits} ${were} added to it.`
    : `"${title}" was deleted or isn't shared with you any more. Your ${edits} ${were} added to it.`;
}
