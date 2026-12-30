import { useState } from 'react';
import { Button } from '../design/Button';
import styles from './PublishDialog.module.css';
import { ReadLink } from './ReadLink';

/** The full address of a post, to copy or to open. */
export function PostAddress({ path }: { path: string }) {
  const [result, setResult] = useState('');
  const address = window.location.origin + path;
  const copy = () => {
    navigator.clipboard.writeText(address).then(
      () => setResult('Copied.'),
      () => setResult("The browser didn't allow copying. Select the address and copy it."),
    );
  };
  return (
    <div className={styles.done}>
      <input
        readOnly
        aria-label="Address of the post"
        value={address}
        onFocus={(event) => event.target.select()}
      />
      <Button onPress={copy}>Copy</Button>
      <ReadLink path={path} />
      <p role="status">{result}</p>
    </div>
  );
}
