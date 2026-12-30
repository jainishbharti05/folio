import type { Page } from '@folio/sync-client';
import { useState } from 'react';
import { sharingApi } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';

/** Asks first, because only an owner of the note can let this person in again. */
export function LeaveDialog({ page, onClose }: { page: Page; onClose: () => void }) {
  const { account, sync } = useNotes();
  const [state, setState] = useState<'asking' | 'leaving' | 'failed'>('asking');
  const leave = async () => {
    setState('leaving');
    try {
      await sharingApi.setRole(page.id, account.user.id, null);
      sync.retryNow();
      onClose();
    } catch {
      setState('failed');
    }
  };
  return (
    <Dialog
      title={`Leave "${pageTitle(page)}"?`}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Stay</Button>
          <Button look="danger" isDisabled={state === 'leaving'} onPress={() => void leave()}>
            Leave note
          </Button>
        </>
      }
    >
      <p>It goes from your list and from this device. An owner of the note can invite you again.</p>
      {state === 'failed' && <p role="alert">Leaving needs a connection. Nothing changed.</p>}
    </Dialog>
  );
}
