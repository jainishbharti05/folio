import type { ReactNode } from 'react';
import type { SharedPlace } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { useSyncStatus } from '../data/useSyncStatus';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { AddPeople } from './AddPeople';
import { InviteLinks } from './InviteLinks';
import { PeopleList, type ListedPerson } from './PeopleList';
import { PublicLink } from './PublicLink';
import styles from './Sharing.module.css';
import { useSharing } from './useSharing';

interface SharingDialogProps {
  title: string;
  place: SharedPlace;
  /** Shown until the server has answered. The names are on this device, the addresses aren't. */
  known: readonly ListedPerson[];
  /** Above the people. It gets the newest list, and if anyone with the link can read it too. */
  describe: (people: readonly ListedPerson[], isPublic: boolean) => ReactNode;
  /** This person just allowed or refused Google contacts, and goes on here. */
  isBackFromGoogle: boolean;
  /** Below the links. */
  children?: ReactNode;
  onClose: () => void;
}

/** For owners: who can open something, what they may do, and how more people get in. */
export function SharingDialog({
  title,
  place,
  known,
  describe,
  isBackFromGoogle,
  children,
  onClose,
}: SharingDialogProps) {
  const { account } = useNotes();
  const tools = useSharing(place);
  const { sharing, hasFailed, isBusy } = tools;
  const isOffline = useSyncStatus().connection === 'offline';
  const isOff = isOffline || isBusy || !sharing;
  const people = sharing?.people ?? known;
  const waiting = sharing?.waiting ?? [];
  const publicPath = sharing?.publicPath ?? null;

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
      <AddPeople
        place={place}
        taken={[...(sharing?.people ?? []), ...waiting].map(({ email }) => email.toLowerCase())}
        isOffline={isOffline}
        isDisabled={isOff}
        isBackFromGoogle={isBackFromGoogle}
        onAdd={tools.addPerson}
      />
      <section className={styles.section}>
        <h3>People</h3>
        {describe(people, publicPath !== null)}
        <PeopleList
          people={people}
          myId={account.user.id}
          isDisabled={isOff}
          onChange={tools.setRole}
          waiting={waiting}
          onChangeWaiting={(email, role) =>
            role ? void tools.addPerson(email, role) : tools.stopWaitingFor(email)
          }
        />
      </section>
      {place.type === 'page' ? (
        <PublicLink path={publicPath} isDisabled={isOff} onChange={tools.setPublicLink} />
      ) : (
        <InviteLinks
          invites={sharing?.invites ?? []}
          newLink={tools.newLink}
          isDisabled={isOff}
          onCreate={tools.createLink}
          onRevoke={tools.revokeLink}
        />
      )}
      {children}
    </Dialog>
  );
}
