import { useState, type ReactNode } from 'react';
import { sharingApi, type SharedPlace } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';

interface LeaveDialogProps {
  place: SharedPlace;
  name: string;
  /** What leaving means. */
  children: ReactNode;
  onClose: () => void;
}

/** Asks first, because only an owner can let this person in again. */
export function LeaveDialog({ place, name, children, onClose }: LeaveDialogProps) {
  const { account, sync } = useNotes();
  const [state, setState] = useState<'asking' | 'leaving' | 'failed'>('asking');
  const leave = async () => {
    setState('leaving');
    try {
      await sharingApi.setRole(place, account.user.id, null);
      sync.retryNow();
      onClose();
    } catch {
      setState('failed');
    }
  };
  return (
    <Dialog
      title={`Leave "${name}"?`}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Stay</Button>
          <Button look="danger" isDisabled={state === 'leaving'} onPress={() => void leave()}>
            Leave {place.type === 'page' ? 'note' : 'team'}
          </Button>
        </>
      }
    >
      <p>{children}</p>
      {state === 'failed' && <p role="alert">Leaving needs a connection. Nothing changed.</p>}
    </Dialog>
  );
}
