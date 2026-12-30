import type { Page } from '@folio/sync-client';
import { useNotes } from '../data/NotesProvider';
import { ROLE_NAMES } from '../data/access';
import { pageTitle } from '../data/page-title';
import { useSyncStatus } from '../data/useSyncStatus';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { InviteLinks } from './InviteLinks';
import { PeopleList, type ListedPerson } from './PeopleList';
import styles from './Sharing.module.css';
import { useSharing } from './useSharing';

interface ShareDialogProps {
  page: Page;
  onClose: () => void;
}

/** For owners: who can open this note, what they may do, and links that let more people in. */
export function ShareDialog({ page, onClose }: ShareDialogProps) {
  const { account } = useNotes();
  const { sharing, newLink, hasFailed, isBusy, setRole, createLink, revokeLink } = useSharing(
    page.id,
  );
  const isOffline = useSyncStatus().connection === 'offline';
  const isOff = isOffline || isBusy || !sharing;
  // The names are on this device. The addresses come with the server's answer.
  const people: ListedPerson[] = sharing?.people ?? page.people;
  const isAlone = people.every(({ id }) => id === account.user.id);

  return (
    <Dialog
      title={`Share "${pageTitle(page)}"`}
      isOpen
      isWide
      onClose={onClose}
      actions={<Button onPress={onClose}>Done</Button>}
    >
      {isOffline && <p role="status">Sharing needs a connection.</p>}
      {hasFailed && !isOffline && (
        <p role="alert" className={styles.problem}>
          The server didn&apos;t answer, so nothing changed. Try again.
        </p>
      )}
      <section className={styles.section}>
        <h3>People</h3>
        {isAlone && <p className={styles.hint}>Only you can open this.</p>}
        <PeopleList people={people} myId={account.user.id} isDisabled={isOff} onChange={setRole} />
      </section>
      <InviteLinks
        invites={sharing?.invites ?? []}
        newLink={newLink}
        isDisabled={isOff}
        onCreate={createLink}
        onRevoke={revokeLink}
      />
    </Dialog>
  );
}

/** For everyone else who can open the note. Only names, because addresses are private. */
export function PeopleDialog({ page, onClose }: ShareDialogProps) {
  const { account } = useNotes();
  return (
    <Dialog
      title="Who can open this note"
      isOpen
      onClose={onClose}
      actions={<Button onPress={onClose}>Done</Button>}
    >
      <PeopleList people={page.people} myId={account.user.id} />
      <p className={styles.hint}>
        {ROLE_NAMES[page.role]} is what you may do here. An owner can change it.
      </p>
    </Dialog>
  );
}
