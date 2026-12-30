import type { Page } from '@folio/sync-client';
import { useState } from 'react';
import { blogApi } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { Button } from '../design/Button';
import { Dialog } from '../design/Dialog';

interface UnpublishDialogProps {
  page: Page;
  onClose: () => void;
}

/** Asks first, because readers notice. */
export function UnpublishDialog({ page, onClose }: UnpublishDialogProps) {
  const { sync } = useNotes();
  const [state, setState] = useState<'asking' | 'busy' | 'failed'>('asking');
  const unpublish = async () => {
    setState('busy');
    try {
      await blogApi.unpublish(page.id);
      sync.retryNow();
      onClose();
    } catch {
      setState('failed');
    }
  };
  return (
    <Dialog
      title={`Unpublish "${pageTitle(page)}"?`}
      isOpen
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Keep it public</Button>
          <Button look="danger" isDisabled={state === 'busy'} onPress={() => void unpublish()}>
            Unpublish
          </Button>
        </>
      }
    >
      <p>
        The address stops working at once. Someone may have saved a copy, and Folio can&apos;t take
        that back. Your note stays as it is, and publishing it again brings back the same address.
      </p>
      {state === 'failed' && (
        <p role="alert">The server didn&apos;t answer, so it is still public. Try again.</p>
      )}
    </Dialog>
  );
}
