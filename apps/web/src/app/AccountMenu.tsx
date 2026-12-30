import { useNavigate } from '@tanstack/react-router';
import { ChevronsUpDown, LogOut, Settings } from 'lucide-react';
import { useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { SignOutDialog } from '../account/SignOutDialog';
import { useNotes } from '../data/NotesProvider';
import { Avatar, initials } from '../design/Avatar';
import { Menu, MenuItem } from '../design/Menu';
import styles from './AccountMenu.module.css';

/** `compact` shows only the initials, for the header on phones. */
export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { account } = useNotes();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const { name } = account.user;

  return (
    <>
      <Menu
        label="Account"
        trigger={
          <AriaButton
            {...(compact && { 'aria-label': `${initials(name)}, account of ${name}` })}
            className={`${styles.trigger} ${compact ? styles.compact : ''}`}
          >
            <Avatar name={name} />
            {!compact && (
              <>
                <span className={styles.name}>{name}</span>
                <ChevronsUpDown size={16} aria-hidden />
              </>
            )}
          </AriaButton>
        }
      >
        <MenuItem icon={<Settings size={18} />} onAction={() => void navigate({ to: '/settings' })}>
          Settings
        </MenuItem>
        <MenuItem icon={<LogOut size={18} />} onAction={() => setSigningOut(true)}>
          Sign out
        </MenuItem>
      </Menu>
      <SignOutDialog isOpen={signingOut} onClose={() => setSigningOut(false)} />
    </>
  );
}
