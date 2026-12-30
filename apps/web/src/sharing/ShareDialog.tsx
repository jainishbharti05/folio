import type { Page } from '@folio/sync-client';
import { useBlogDialogs } from '../blog/BlogDialogs';
import { peopleWithAccess, ROLE_NAMES } from '../data/access';
import { useNotes } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { useWorkspaceOf } from '../data/workspaces';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { PeopleList } from './PeopleList';
import styles from './Sharing.module.css';
import { SharingDialog } from './SharingDialog';

interface ShareDialogProps {
  page: Page;
  onClose: () => void;
}

/** For owners of one note. In a team, the members come with the team and only guests are listed. */
export function ShareDialog({
  page,
  isBackFromGoogle,
  onClose,
}: ShareDialogProps & { isBackFromGoogle: boolean }) {
  const { account } = useNotes();
  const workspace = useWorkspaceOf(page);
  return (
    <SharingDialog
      title={`Share "${pageTitle(page)}"`}
      place={{ type: 'page', id: page.id }}
      known={page.people}
      isBackFromGoogle={isBackFromGoogle}
      describe={(people, isPublic) => {
        if (workspace?.kind === 'team') {
          return (
            <p className={styles.hint}>
              Everyone in {workspace.name} can open this. A role that you give someone here only
              counts if it lets them do more than the team does.
            </p>
          );
        }
        const isAlone = people.every(({ id }) => id === account.user.id);
        return (
          isAlone && (
            <p className={styles.hint}>
              {isPublic
                ? 'Only you can change this. Anyone with the link can read it.'
                : 'Only you can open this.'}
            </p>
          )
        );
      }}
      onClose={onClose}
    >
      <BlogSection page={page} onLeave={onClose} />
    </SharingDialog>
  );
}

/** A link shows the note as it is. This publishes a copy that stays until it is republished. */
function BlogSection({ page, onLeave }: { page: Page; onLeave: () => void }) {
  const { publish } = useBlogDialogs();
  const isPublic = page.post?.status === 'published';
  return (
    <section className={styles.section}>
      <h3>Blog</h3>
      <div className={styles.blog}>
        <p className={styles.hint}>
          {isPublic
            ? 'This note is published. Anyone with the address can read the post.'
            : 'Publish a copy that anyone can read without signing in.'}
        </p>
        <Button
          onPress={() => {
            onLeave();
            publish(page.id);
          }}
        >
          {isPublic ? 'Republish' : 'Publish to blog'}
        </Button>
      </div>
    </section>
  );
}

/** For everyone else who can open the note. Only names, because addresses are private. */
export function PeopleDialog({ page, onClose }: ShareDialogProps) {
  const { account } = useNotes();
  const people = peopleWithAccess(page, useWorkspaceOf(page));
  return (
    <Dialog
      title="Who can open this note"
      isOpen
      onClose={onClose}
      actions={<Button onPress={onClose}>Done</Button>}
    >
      <PeopleList people={people} myId={account.user.id} />
      <p className={styles.hint}>
        {ROLE_NAMES[page.role]} is what you may do here. An owner can change it.
      </p>
    </Dialog>
  );
}
