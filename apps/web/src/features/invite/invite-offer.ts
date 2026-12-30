import type { InviteOffer } from '@folio/protocol';
import { useEffect, useState } from 'react';
import { inviteApi } from '../../data/api';

export type Offer = InviteOffer | { state: 'checking' } | { state: 'unreachable' };

/** What the link is for. Works without being signed in. */
export function useInviteOffer(token: string): Offer {
  const [offer, setOffer] = useState<Offer>({ state: 'checking' });
  useEffect(() => {
    let left = false;
    inviteApi.look(token).then(
      (answer) => !left && setOffer(answer),
      () => !left && setOffer({ state: 'unreachable' }),
    );
    return () => {
      left = true;
    };
  }, [token]);
  return offer;
}
