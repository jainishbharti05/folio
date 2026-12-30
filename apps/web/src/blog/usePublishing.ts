import type { PostCheck } from '@folio/protocol';
import type { Page } from '@folio/sync-client';
import { useEffect, useState } from 'react';
import { blogApi } from '../data/api';
import { useNotes } from '../data/NotesProvider';
import { useSyncStatus } from '../data/useSyncStatus';

export type PublishingState =
  | 'offline'
  /** The server doesn't have everything that this device shows. */
  | 'waiting'
  | 'checking'
  | 'ready'
  | 'busy'
  | 'failed'
  | 'published';

export interface Publishing {
  state: PublishingState;
  /** Null until the server has looked at the note. */
  check: PostCheck | null;
  publish: (slug: string) => void;
  saveDraft: (slug: string) => void;
}

/** Turns a note into a post. The server makes it from its own copy, so that has to be complete. */
export function usePublishing(page: Page, onDraftSaved: () => void): Publishing {
  const { sync } = useNotes();
  const { connection, unsentPages, unsentImages } = useSyncStatus();
  const [check, setCheck] = useState<PostCheck | null>(null);
  const [step, setStep] = useState<'choosing' | 'busy' | 'failed' | 'published'>('choosing');
  const isOffline = connection === 'offline';
  const isWaiting =
    unsentPages.has(page.id) || unsentImages.some(({ pageId }) => pageId === page.id);
  const canCheck = !isOffline && !isWaiting;

  useEffect(() => {
    if (!canCheck) return;
    let left = false;
    blogApi.check(page.id).then(
      (answer) => !left && setCheck(answer),
      () => !left && setStep('failed'),
    );
    return () => {
      left = true;
    };
  }, [page.id, canCheck]);

  const run = async (change: () => Promise<void>, onDone: () => void) => {
    setStep('busy');
    try {
      await change();
      sync.retryNow();
      onDone();
    } catch {
      setStep('failed');
    }
  };

  const waitingFor = (): PublishingState => {
    if (step === 'busy' || step === 'published') return step;
    if (isOffline) return 'offline';
    if (isWaiting) return 'waiting';
    if (step === 'failed') return 'failed';
    return check ? 'ready' : 'checking';
  };

  return {
    state: waitingFor(),
    check,
    publish: (slug) =>
      void run(
        () => blogApi.publish(page.id, slug),
        () => setStep('published'),
      ),
    saveDraft: (slug) => void run(() => blogApi.saveDraft(page.id, slug), onDraftSaved),
  };
}
