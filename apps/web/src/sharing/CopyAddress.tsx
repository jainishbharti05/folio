import { useState } from 'react';
import { Button } from '../design/Button';
import styles from './Sharing.module.css';

interface CopyAddressProps {
  label: string;
  path: string;
  /** Until something was copied. */
  hint?: string;
}

/** An address of this app to send to someone. */
export function CopyAddress({ label, path, hint }: CopyAddressProps) {
  const [result, setResult] = useState<string | null>(null);
  const address = window.location.origin + path;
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
        aria-label={label}
        value={address}
        onFocus={(event) => event.target.select()}
      />
      <Button onPress={copy}>Copy</Button>
      <p role="status" className={styles.hint}>
        {result ?? hint}
      </p>
    </div>
  );
}
