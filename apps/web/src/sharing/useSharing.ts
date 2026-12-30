import type { AddedPerson, CreatedInvite, GuestRole, Role, Sharing } from '@folio/protocol';
import { useEffect, useMemo, useState } from 'react';
import { inviteApi, sharingApi, type SharedPlace } from '../data/api';

export interface SharingTools {
  /** Null until the server has answered. */
  sharing: Sharing | null;
  /** The link to a team that was just made. Its address is shown only now. */
  newLink: CreatedInvite | null;
  /** The last change or question didn't reach the server. */
  hasFailed: boolean;
  isBusy: boolean;
  /** Null if it didn't work. */
  addPerson: (email: string, role: GuestRole) => Promise<AddedPerson | null>;
  stopWaitingFor: (email: string) => void;
  setRole: (userId: string, role: Role | null) => void;
  setPublicLink: (isOn: boolean) => void;
  createLink: (role: GuestRole) => void;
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

  const run = async <Result>(change: () => Promise<Result>): Promise<Result | null> => {
    setIsBusy(true);
    setHasFailed(false);
    try {
      const result = await change();
      setSharing(await sharingApi.read(place));
      return result;
    } catch {
      setHasFailed(true);
      return null;
    } finally {
      setIsBusy(false);
    }
  };

  return {
    sharing,
    newLink,
    hasFailed,
    isBusy,
    addPerson: (email, role) => run(() => sharingApi.add(place, email, role)),
    stopWaitingFor: (email) => void run(() => sharingApi.stopWaitingFor(place, email)),
    setRole: (userId, role) => void run(() => sharingApi.setRole(place, userId, role)),
    setPublicLink: (isOn) => void run(() => sharingApi.setPublicLink(id, isOn)),
    createLink: (role) => void run(async () => setNewLink(await inviteApi.create(id, role))),
    revokeLink: (inviteId) =>
      void run(async () => {
        await inviteApi.revoke(inviteId);
        if (newLink?.id === inviteId) setNewLink(null);
      }),
  };
}
