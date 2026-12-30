import type { SignInOptions, SignInProvider } from '@folio/protocol';
import { useEffect, useState, type ReactNode } from 'react';
import { fetchSignInOptions, signInAsDevelopmentUser, startSignIn } from '../../data/api';
import { Button } from '../../design/Button';
import { Cover } from '../../design/Cover';
import styles from './SignIn.module.css';

const PROVIDER_NAMES: Record<SignInProvider, string> = { google: 'Google', github: 'GitHub' };
const COVER = { pattern: 'wave', palette: 0, seed: 4 } as const;
const OFFLINE = 'Connect to the internet to sign in the first time.';

/** The provider sends people back to /?sign-in-failed=google when something goes wrong there. */
function readFailure(): string | null {
  const provider = new URLSearchParams(window.location.search).get('sign-in-failed');
  if (provider !== 'google' && provider !== 'github') return null;
  return `${PROVIDER_NAMES[provider]} didn't finish signing you in. Try again.`;
}

interface SignInProps {
  reachable: boolean;
  /** Where to go after signing in. */
  returnTo?: string;
  /** What to say instead of what Folio is. */
  intro?: ReactNode;
}

export function SignIn({ reachable, returnTo = '/', intro }: SignInProps) {
  const [options, setOptions] = useState<SignInOptions | null>(null);
  const [message, setMessage] = useState(() => (reachable ? readFailure() : OFFLINE));
  const [opening, setOpening] = useState<string | null>(null);
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!reachable) return;
    fetchSignInOptions().then(setOptions, () => setMessage(OFFLINE));
  }, [reachable]);

  /** `signIn` gives the address to go to next, or null if the password is wrong. */
  const attempt = async (name: string, signIn: () => Promise<string | null>) => {
    setOpening(name);
    setMessage(null);
    try {
      const address = await signIn();
      if (address) {
        window.location.assign(address);
        return;
      }
      setOpening(null);
      setMessage('That password is wrong. It is in the .env file of the server.');
    } catch {
      setOpening(null);
      setMessage(`Couldn't open ${name}. Check your connection and try again.`);
    }
  };

  const nothingSetUp = options?.providers.length === 0 && options.developmentUsers.length === 0;

  return (
    <div className={styles.page}>
      <Cover cover={COVER} shape="wide" className={styles.cover} />
      <main className={styles.form}>
        {intro ? (
          <div className={styles.intro}>{intro}</div>
        ) : (
          <>
            <h1>Folio</h1>
            <p className={styles.lead}>Notes, tasks and drawings that keep working offline.</p>
          </>
        )}
        {message && (
          <p role="alert" className={styles.message}>
            {message}
          </p>
        )}
        <div className={styles.buttons}>
          {options?.providers.map((provider) => {
            const name = PROVIDER_NAMES[provider];
            return (
              <Button
                key={provider}
                look="main"
                isDisabled={opening !== null}
                onPress={() => void attempt(name, () => startSignIn(provider, returnTo))}
              >
                {opening === name ? `Opening ${name}` : `Continue with ${name}`}
              </Button>
            );
          })}
          {options?.developmentPassword && (
            <label className={styles.password}>
              Password for the test accounts
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
          )}
          {options?.developmentUsers.map((user) => (
            <Button
              key={user.key}
              isDisabled={opening !== null}
              onPress={() =>
                void attempt(user.name, async () => {
                  return (await signInAsDevelopmentUser(user.key, password)) ? returnTo : null;
                })
              }
            >
              Continue as {user.name}
            </Button>
          ))}
          {!reachable && <Button onPress={() => window.location.reload()}>Try again</Button>}
        </div>
        {options && options.developmentUsers.length > 0 && (
          <p className={styles.hint}>
            Asha and Ben are test accounts. They exist only while developing.
          </p>
        )}
        {nothingSetUp && (
          <p className={styles.hint}>
            No way to sign in is set up yet. The steps are in .env.example.
          </p>
        )}
      </main>
    </div>
  );
}
