import { INVITE_DAYS, INVITE_PATH, type GuestRole, type InviteLink } from '@folio/protocol';
import { useState } from 'react';
import { ROLE_NAMES } from '../data/access';
import { Button } from '../design/Button';
import { Choices } from '../design/Choices';
import { CopyAddress } from './CopyAddress';
import styles from './Sharing.module.css';

interface InviteLinksProps {
  invites: readonly InviteLink[];
  /** The one that was just made, with the part of its address that is shown once. */
  newLink: (InviteLink & { token: string }) | null;
  isDisabled: boolean;
  onCreate: (role: GuestRole) => void;
  onRevoke: (inviteId: string) => void;
}

const ROLES = (['viewer', 'editor'] as const).map((id) => ({ id, name: ROLE_NAMES[id] }));

/** Links to a team. Whoever joins with one has an account, so everyone in it has a name. */
export function InviteLinks({
  invites,
  newLink,
  isDisabled,
  onCreate,
  onRevoke,
}: InviteLinksProps) {
  const [role, setRole] = useState<GuestRole>('viewer');
  const older = invites.filter(({ id }) => id !== newLink?.id);
  const links = newLink ? [newLink, ...older] : older;
  return (
    <section className={styles.section}>
      <h3 id="invite-role">Invite with a link</h3>
      <p className={styles.hint}>
        Whoever has the link can join after signing in. It works for {INVITE_DAYS} days, and people
        who joined stay until you remove them.
      </p>
      <div className={styles.newLink}>
        <Choices labelledBy="invite-role" options={ROLES} value={role} onChange={setRole} />
        <Button look="main" isDisabled={isDisabled} onPress={() => onCreate(role)}>
          Create link
        </Button>
      </div>
      {newLink && (
        <CopyAddress
          key={newLink.id}
          label="Address of the new link"
          path={INVITE_PATH + newLink.token}
          hint="Copy it now. Folio doesn't store the address, so it can't show it again."
        />
      )}
      {links.length > 0 && (
        <ul className={styles.links} aria-label="Links that work">
          {links.map((invite) => (
            <li key={invite.id}>
              <span>
                {ROLE_NAMES[invite.role]}, until {formatDay(invite.expiresAt)}
              </span>
              <Button
                isDisabled={isDisabled}
                aria-label={`Revoke the link: ${ROLE_NAMES[invite.role]}, until ${formatDay(invite.expiresAt)}`}
                onPress={() => onRevoke(invite.id)}
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function formatDay(time: string): string {
  const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });
  return format.format(new Date(time));
}
