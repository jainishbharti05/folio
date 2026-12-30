import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { inviteApi } from '../../data/api';
import { useNotes } from '../../data/NotesProvider';
import { useTeams } from '../../data/workspaces';
import { Button } from '../../design/Button';
import { useInviteOffer } from './invite-offer';
import { InviteOfferText } from './InviteOfferText';
import styles from './InviteScreen.module.css';

/** Opening a link doesn't join yet, so a program that previews links can't use it. */
export function InviteScreen({ token }: { token: string }) {
  const { account, sync } = useNotes();
  const offer = useInviteOffer(token);
  const [teamId, setTeamId] = useState<string | null>(null);
  const [state, setState] = useState<'asking' | 'joining' | 'failed'>('asking');
  useOpenOnceHere(teamId);

  const accept = async () => {
    setState('joining');
    try {
      setTeamId(await inviteApi.accept(token));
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

/** They are in the team on the server at once, and here a moment later. */
function useOpenOnceHere(teamId: string | null): void {
  const navigate = useNavigate();
  const isHere = useTeams().some(({ id }) => id === teamId);
  useEffect(() => {
    if (teamId && isHere)
      void navigate({ to: '/teams/$teamId', params: { teamId }, replace: true });
  }, [teamId, isHere, navigate]);
}
