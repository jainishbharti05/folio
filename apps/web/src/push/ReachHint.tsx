import { useState } from 'react';
import { Button } from '../design/Button';
import { describeDevice, type Device } from './device';
import { usePush } from './PushProvider';
import styles from './ReachHint.module.css';

/** Says how to get reminders on this device while the app is closed. Nothing once they are on. */
export function ReachHint() {
  const { reach, turnOn } = usePush();
  const [state, setState] = useState<'ready' | 'asking' | 'failed'>('ready');
  const device = describeDevice(navigator);

  if (reach === 'on') return null;
  if (reach === 'not-supported') {
    return (
      <p className={styles.hint}>This browser can&apos;t show reminders while Folio is closed.</p>
    );
  }
  if (reach === 'not-set-up') {
    return (
      <p className={styles.hint}>
        Reminders can&apos;t reach devices yet. The server needs its keys, as .env.example explains.
      </p>
    );
  }
  if (reach === 'home-screen-first') {
    return (
      <div className={styles.hint}>
        <p>To get reminders on this {device.system}, add Folio to your Home Screen:</p>
        <ol>
          <li>Open Folio in Safari and tap Share.</li>
          <li>Tap Add to Home Screen.</li>
          <li>Open Folio from there, sign in, and turn on notifications.</li>
        </ol>
      </div>
    );
  }
  if (reach === 'blocked') {
    return (
      <p className={styles.hint}>
        This browser blocks notifications from Folio. {howToAllow(device)}
      </p>
    );
  }

  const ask = () => {
    setState('asking');
    turnOn().then(
      () => setState('ready'),
      () => setState('failed'),
    );
  };
  return (
    <div className={styles.hint}>
      <p>Reminders can reach this device when the app is closed.</p>
      <Button isDisabled={state === 'asking'} onPress={ask}>
        Turn on notifications
      </Button>
      {state === 'failed' && (
        <p role="alert">Couldn&apos;t turn them on. Check your connection and try again.</p>
      )}
    </div>
  );
}

function howToAllow({ system, browser }: Device): string {
  if (system === 'iPhone' || system === 'iPad') {
    return 'To allow them, open Settings, then Notifications, then Folio.';
  }
  if (browser === 'Safari') {
    return 'To allow them, open Safari Settings, then Websites, then Notifications.';
  }
  return 'To allow them, click the icon to the left of the address and change Notifications.';
}
