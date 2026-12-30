import { INVITE_DAYS, INVITE_PATH, type InviteLink, type LinkRole } from '@folio/protocol';
import { useState } from 'react';
import { ROLE_NAMES } from '../data/access';
import { Button } from '../design/Button';
import { Choices } from '../design/Choices';
import styles from './Sharing.module.css';

interface InviteLinksProps {
  invites: readonly InviteLink[];
  /** The one that was just made, with the part of its address that is shown once. */
  newLink: (InviteLink & { token: string }) | null;
  isDisabled: boolean;
  onCreate: (role: LinkRole) => void;
  onRevoke: (inviteId: string) => void;
}

const ROLES = (['viewer', 'editor'] as const).map((id) => ({ id, name: ROLE_NAMES[id] }));

export function InviteLinks({
  invites,
  newLink,
  isDisabled,
  onCreate,
  onRevoke,
}: InviteLinksProps) {
  const [role, setRole] = useState<LinkRole>('viewer');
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
      {newLink && <NewLink key={newLink.id} link={newLink} />}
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

function NewLink({ link }: { link: { role: LinkRole; token: string } }) {
  const [result, setResult] = useState<string | null>(null);
  const address = `${window.location.origin}${INVITE_PATH}${link.token}`;
  const copy = () => {
    navigator.clipboard.writeText(address).then(
      () => setResult('Copied.'),
      () => setResult("The browser didn't allow copying. Select the address and copy it."),
    );
  };
  return (
    <div className={styles.address}>
      <input
        readOnly
        aria-label="Address of the new link"
        value={address}
        onFocus={(event) => event.target.select()}
      />
      <Button onPress={copy}>Copy</Button>
      <p role="status" className={styles.hint}>
        {result ?? "Copy it now. Folio doesn't store the address, so it can't show it again."}
      </p>
    </div>
  );
}

function formatDay(time: string): string {
  const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'long' });
  return format.format(new Date(time));
}
