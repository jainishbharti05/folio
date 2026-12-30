import type { SuggestedPeople } from '@folio/protocol';
import { useState } from 'react';
import { peopleApi } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { Button } from '../design/Button';
import styles from './Sharing.module.css';
import { rememberSharing } from './sharing-return';

interface ConnectContactsProps {
  state: SuggestedPeople['googleContacts'];
  placeId: string;
  isBackFromGoogle: boolean;
}

/** Google asks for the permission on its own page, so the browser goes there and comes back. */
export function ConnectContacts({ state, placeId, isBackFromGoogle }: ConnectContactsProps) {
  const { account } = useNotes();
  const [isLeaving, setIsLeaving] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);

  if (state === 'failed') {
    return (
      <p className={styles.hint}>
        Google contacts didn&apos;t answer. You can still type a whole email address.
      </p>
    );
  }
  if (state !== 'available') return null;

  const connect = async () => {
    setIsLeaving(true);
    try {
      const address = await peopleApi.askForGoogleContacts(window.location.pathname);
      rememberSharing(placeId);
      window.location.assign(address);
    } catch {
      setIsLeaving(false);
      setHasFailed(true);
    }
  };

  return (
    <div className={styles.contacts}>
      <p className={styles.hint} role={hasFailed || isBackFromGoogle ? 'alert' : undefined}>
        {hasFailed
          ? "Couldn't open Google. Try again in a moment."
          : isBackFromGoogle
            ? `Your contacts aren't connected. On Google's page, choose ${account.user.email} and allow both kinds of contacts.`
            : 'Get suggestions from your Google contacts too. Folio looks them up while you type and stores none.'}
      </p>
      <Button isDisabled={isLeaving} onPress={() => void connect()}>
        {isLeaving ? 'Opening Google' : 'Connect Google contacts'}
      </Button>
    </div>
  );
}
