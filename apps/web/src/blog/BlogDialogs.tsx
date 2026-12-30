import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { usePages } from '../data/NotesProvider';
import { ChooseNoteDialog } from './ChooseNoteDialog';
import { PublishDialog } from './PublishDialog';
import { UnpublishDialog } from './UnpublishDialog';

interface OpenBlogDialogs {
  /** Asks which note becomes a post. */
  chooseNote: () => void;
  publish: (pageId: string) => void;
  unpublish: (pageId: string) => void;
}

type Shown = { type: 'choose' } | { type: 'publish' | 'unpublish'; pageId: string };

const BlogDialogsContext = createContext<OpenBlogDialogs | null>(null);

/** One place for them, because notes, their lists and the Blog screen all open them. */
export function BlogDialogsProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const open = useMemo<OpenBlogDialogs>(
    () => ({
      chooseNote: () => setShown({ type: 'choose' }),
      publish: (pageId) => setShown({ type: 'publish', pageId }),
      unpublish: (pageId) => setShown({ type: 'unpublish', pageId }),
    }),
    [],
  );
  const close = useCallback(() => setShown(null), []);
  const pageId = shown && 'pageId' in shown ? shown.pageId : null;
  // Someone may delete the note, or take the role away, while the dialog is open.
  const page = usePages().find(({ id, role }) => id === pageId && role === 'owner');

  return (
    <BlogDialogsContext value={open}>
      {children}
      {shown?.type === 'choose' && <ChooseNoteDialog onChoose={open.publish} onClose={close} />}
      {shown?.type === 'publish' && page && (
        <PublishDialog key={page.id} page={page} onClose={close} />
      )}
      {shown?.type === 'unpublish' && page && <UnpublishDialog page={page} onClose={close} />}
    </BlogDialogsContext>
  );
}

export function useBlogDialogs(): OpenBlogDialogs {
  const dialogs = use(BlogDialogsContext);
  if (!dialogs) throw new Error('useBlogDialogs needs a BlogDialogsProvider above it.');
  return dialogs;
}
