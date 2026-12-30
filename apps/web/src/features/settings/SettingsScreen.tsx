import { Monitor, Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { SignOutDialog } from '../../account/SignOutDialog';
import { useNotes } from '../../data/NotesProvider';
import { Avatar } from '../../design/Avatar';
import { Button } from '../../design/Button';
import { Choices } from '../../design/Choices';
import { saveTheme, useTheme } from '../../design/theme';
import { SyncStatus } from '../../sync/SyncStatus';
import { DeletedPages } from './DeletedPages';
import { DeviceFacts } from './DeviceFacts';
import styles from './SettingsScreen.module.css';

const THEMES = [
  { id: 'system', text: 'Match system', Icon: Monitor },
  { id: 'light', text: 'Light', Icon: Sun },
  { id: 'dark', text: 'Dark', Icon: Moon },
] as const;

const THEME_OPTIONS = THEMES.map(({ id, text, Icon }) => ({
  id,
  name: (
    <>
      <Icon size={16} aria-hidden />
      {text}
    </>
  ),
}));

/** What is about this person and this device. */
export function SettingsScreen() {
  const { user } = useNotes().account;
  const theme = useTheme();
  const [signingOut, setSigningOut] = useState(false);
  return (
    <div className={styles.screen}>
      <header className={styles.header}>
        <h1>Settings</h1>
        <div className={styles.status}>
          <SyncStatus />
        </div>
      </header>
      <section>
        <h2>Account</h2>
        <div className={styles.account}>
          <Avatar name={user.name} />
          <p className={styles.person}>
            <strong>{user.name}</strong>
            <span>{user.email}</span>
          </p>
          <Button onPress={() => setSigningOut(true)}>Sign out</Button>
        </div>
      </section>
      <section>
        <h2 id="theme">Theme</h2>
        <div className={styles.themes}>
          <Choices labelledBy="theme" options={THEME_OPTIONS} value={theme} onChange={saveTheme} />
        </div>
      </section>
      <section>
        <h2>This device</h2>
        <DeviceFacts />
      </section>
      <DeletedPages />
      <SignOutDialog isOpen={signingOut} onClose={() => setSigningOut(false)} />
    </div>
  );
}
