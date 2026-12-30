import { useState } from 'react';
import { endSession } from '../data/api';
import { useNotes, useRefusedPages } from '../data/NotesProvider';
import { useSyncStatus } from '../data/useSyncStatus';
import { forgetAccount } from '../data/remembered-account';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';
import { unregister } from '../push/subscription';

interface SignOutDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Always asks first. Edits that never left this device would be lost. */
export function SignOutDialog({ isOpen, onClose }: SignOutDialogProps) {
  const { store, sync } = useNotes();
  const count = useSyncStatus().unsentPages.size + useRefusedPages().length;
  const [failed, setFailed] = useState(false);

  const signOut = async () => {
    try {
      // The next person on this device must not get these reminders.
      await unregister();
      await endSession();
    } catch {
      setFailed(true);
      return;
    }
    sync.stop();
    await store.erase();
    // Last, so that other tabs reload only once the notes are gone.
    forgetAccount();
    window.location.assign('/');
  };

  return (
    <Dialog
      title="Sign out?"
      isOpen={isOpen}
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Stay signed in</Button>
          <Button look={count > 0 ? 'danger' : 'main'} onPress={() => void signOut()}>
            {count > 0 ? 'Sign out and delete' : 'Sign out'}
          </Button>
        </>
      }
    >
      {count > 0 ? (
        <p>
          {count === 1 ? '1 note has' : `${count} notes have`} edits that are only on this device.
          Signing out deletes them for good.
        </p>
      ) : (
        <p>Your notes are synced. They leave this device and come back when you sign in.</p>
      )}
      {failed && <p role="alert">Signing out needs a connection. Nothing was deleted.</p>}
    </Dialog>
  );
}
