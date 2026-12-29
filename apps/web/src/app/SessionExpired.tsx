import { useState } from 'react';
import { Button } from '../design/Button';
import { SignIn } from '../features/sign-in/SignIn';
import styles from './SessionExpired.module.css';

/** The session ended on the server. Notes on this device keep working, so this only informs. */
export function SessionExpired() {
  const [signingIn, setSigningIn] = useState(false);
  if (signingIn) {
    return (
      <div className={styles.cover}>
        <SignIn reachable />
      </div>
    );
  }
  return (
    <div className={styles.bar} role="status">
      <span>You&apos;ve been signed out. Your notes on this device are safe.</span>
      <Button onPress={() => setSigningIn(true)}>Sign in again</Button>
    </div>
  );
}
