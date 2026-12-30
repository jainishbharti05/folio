import type { ReactNode } from 'react';
import type { SharedPlace } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { useSyncStatus } from '../data/useSyncStatus';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { InviteLinks } from './InviteLinks';
import { PeopleList, type ListedPerson } from './PeopleList';
import styles from './Sharing.module.css';
import { useSharing } from './useSharing';

interface SharingDialogProps {
  title: string;
  place: SharedPlace;
  /** Shown until the server has answered. The names are on this device, the addresses aren't. */
  known: readonly ListedPerson[];
  /** Above the people. It gets the newest list. */
  describe: (people: readonly ListedPerson[]) => ReactNode;
  /** Below the links. */
  children?: ReactNode;
  onClose: () => void;
}

/** For owners: who can open something, what they may do, and links that let more people in. */
export function SharingDialog({
  title,
  place,
  known,
  describe,
  children,
  onClose,
}: SharingDialogProps) {
  const { account } = useNotes();
  const { sharing, newLink, hasFailed, isBusy, setRole, createLink, revokeLink } =
    useSharing(place);
  const isOffline = useSyncStatus().connection === 'offline';
  const isOff = isOffline || isBusy || !sharing;
  const people = sharing?.people ?? known;

  return (
    <Dialog
      title={title}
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
        {describe(people)}
        <PeopleList people={people} myId={account.user.id} isDisabled={isOff} onChange={setRole} />
      </section>
      <InviteLinks
        invites={sharing?.invites ?? []}
        newLink={newLink}
        isDisabled={isOff}
        onCreate={createLink}
        onRevoke={revokeLink}
      />
      {children}
    </Dialog>
  );
}
