import type { Page } from '@folio/sync-client';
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
export function ShareDialog({ page, onClose }: ShareDialogProps) {
  const { account } = useNotes();
  const workspace = useWorkspaceOf(page);
  return (
    <SharingDialog
      title={`Share "${pageTitle(page)}"`}
      place={{ type: 'page', id: page.id }}
      known={page.people}
      describe={(people) => {
        if (workspace?.kind === 'team') {
          return (
            <p className={styles.hint}>
              Everyone in {workspace.name} can open this. A role that you give someone here only
              counts if it lets them do more than the team does.
            </p>
          );
        }
        const isAlone = people.every(({ id }) => id === account.user.id);
        return isAlone && <p className={styles.hint}>Only you can open this.</p>;
      }}
      onClose={onClose}
    />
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
