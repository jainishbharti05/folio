import type { CreatedInvite, LinkRole, Role, Sharing } from '@folio/protocol';
import { useEffect, useMemo, useState } from 'react';
import { inviteApi, sharingApi, type SharedPlace } from '../data/api';

export interface SharingTools {
  /** Null until the server has answered. */
  sharing: Sharing | null;
  /** The link that was just made. Its address is shown only now. */
  newLink: CreatedInvite | null;
  /** The last change or question didn't reach the server. */
  hasFailed: boolean;
  isBusy: boolean;
  setRole: (userId: string, role: Role | null) => void;
  createLink: (role: LinkRole) => void;
  revokeLink: (inviteId: string) => void;
}

/** Who can open a note or a team, and changes to that. The server decides, so this needs a connection. */
export function useSharing({ type, id }: SharedPlace): SharingTools {
  const place = useMemo(() => ({ type, id }), [type, id]);
  const [sharing, setSharing] = useState<Sharing | null>(null);
  const [newLink, setNewLink] = useState<CreatedInvite | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    let left = false;
    sharingApi.read(place).then(
      (answer) => !left && setSharing(answer),
      () => !left && setHasFailed(true),
    );
    return () => {
      left = true;
    };
  }, [place]);

  const run = (change: () => Promise<unknown>) => {
    setIsBusy(true);
    setHasFailed(false);
    change()
      .then(async () => setSharing(await sharingApi.read(place)))
      .catch(() => setHasFailed(true))
      .finally(() => setIsBusy(false));
  };

  return {
    sharing,
    newLink,
    hasFailed,
    isBusy,
    setRole: (userId, role) => run(() => sharingApi.setRole(place, userId, role)),
    createLink: (role) => run(async () => setNewLink(await sharingApi.createLink(place, role))),
    revokeLink: (inviteId) =>
      run(async () => {
        await inviteApi.revoke(inviteId);
        if (newLink?.id === inviteId) setNewLink(null);
      }),
  };
}
