import { useState } from 'react';
import { endSession } from '../data/api';
import { useNotes, usePages } from '../data/NotesProvider';
import { forgetAccount } from '../data/remembered-account';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';

interface SignOutDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Always asks first, because until notes sync, signing out deletes the only copy. */
export function SignOutDialog({ isOpen, onClose }: SignOutDialogProps) {
  const { store } = useNotes();
  const count = usePages().length;
  const [failed, setFailed] = useState(false);

  const signOut = async () => {
    try {
      await endSession();
    } catch {
      setFailed(true);
      return;
    }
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
      {count > 0 && (
        <p>
          {count === 1 ? '1 note is' : `${count} notes are`} only on this device. Signing out
          deletes {count === 1 ? 'it' : 'them'} for good.
        </p>
      )}
      {failed && <p role="alert">Signing out needs a connection. Nothing was deleted.</p>}
    </Dialog>
  );
}
