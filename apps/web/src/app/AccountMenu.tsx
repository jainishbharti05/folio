import { ChevronsUpDown, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { Button as AriaButton } from 'react-aria-components';
import { useNotes } from '../data/NotesProvider';
import { Avatar, initials } from '../design/Avatar';
import { Menu, MenuItem } from '../design/Menu';
import { saveTheme } from '../design/theme';
import styles from './AccountMenu.module.css';
import { SignOutDialog } from './SignOutDialog';

/** `compact` shows only the initials, for the header on phones. */
export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const { account } = useNotes();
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
        <MenuItem icon={<Monitor size={18} />} onAction={() => saveTheme('system')}>
          Match system theme
        </MenuItem>
        <MenuItem icon={<Sun size={18} />} onAction={() => saveTheme('light')}>
          Light theme
        </MenuItem>
        <MenuItem icon={<Moon size={18} />} onAction={() => saveTheme('dark')}>
          Dark theme
        </MenuItem>
        <MenuItem icon={<LogOut size={18} />} onAction={() => setSigningOut(true)}>
          Sign out
        </MenuItem>
      </Menu>
      <SignOutDialog isOpen={signingOut} onClose={() => setSigningOut(false)} />
    </>
  );
}
