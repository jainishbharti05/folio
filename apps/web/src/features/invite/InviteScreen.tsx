import type { Joined } from '@folio/protocol';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { inviteApi } from '../../data/api';
import { useNotes, usePages } from '../../data/NotesProvider';
import { useTeams } from '../../data/workspaces';
import { Button } from '../../design/Button';
import { useInviteOffer } from './invite-offer';
import { InviteOfferText } from './InviteOfferText';
import styles from './InviteScreen.module.css';

/** Opening a link doesn't join yet, so a program that previews links can't use it. */
export function InviteScreen({ token }: { token: string }) {
  const { account, sync } = useNotes();
  const offer = useInviteOffer(token);
  const [joined, setJoined] = useState<Joined | null>(null);
  const [state, setState] = useState<'asking' | 'joining' | 'failed'>('asking');
  useOpenOnceHere(joined);

  const accept = async () => {
    setState('joining');
    try {
      setJoined(await inviteApi.accept(token));
      sync.retryNow();
    } catch {
      setState('failed');
    }
  };

  return (
    <div className={styles.screen}>
      <div className={styles.invite}>
        <InviteOfferText offer={offer} />
        {offer.state === 'open' && (
          <>
            <Button look="main" isDisabled={state === 'joining'} onPress={() => void accept()}>
              {state === 'joining' ? 'Joining' : 'Accept'}
            </Button>
            <p className={styles.account}>You join as {account.user.email}.</p>
          </>
        )}
        {offer.state === 'unreachable' && (
          <Button onPress={() => window.location.reload()}>Try again</Button>
        )}
        {state === 'failed' && (
          <p role="alert">Joining didn&apos;t work. Check your connection and try again.</p>
        )}
      </div>
    </div>
  );
}

/** What they joined is listed on the server at once, and here a moment later. */
function useOpenOnceHere(joined: Joined | null): void {
  const navigate = useNavigate();
  const isPageHere = usePages().some(({ id }) => id === joined?.id);
  const isTeamHere = useTeams().some(({ id }) => id === joined?.id);
  useEffect(() => {
    if (!joined) return;
    if (isPageHere) {
      void navigate({ to: '/notes/$pageId', params: { pageId: joined.id }, replace: true });
    } else if (isTeamHere) {
      void navigate({ to: '/teams/$teamId', params: { teamId: joined.id }, replace: true });
    }
  }, [joined, isPageHere, isTeamHere, navigate]);
}
