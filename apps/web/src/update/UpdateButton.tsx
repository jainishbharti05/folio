import { useState } from 'react';
import { Button } from '../design/Button';
import { updateApp } from './app-version';
import styles from './UpdateButton.module.css';

export function UpdateButton() {
  const [state, setState] = useState<'ready' | 'updating' | 'failed'>('ready');

  const update = () => {
    setState('updating');
    // If it works, the page reloads and this is gone.
    updateApp().catch(() => setState('failed'));
  };

  return (
    <div className={styles.update}>
      <Button look="main" isPending={state === 'updating'} onPress={update}>
        {state === 'updating' ? 'Updating' : 'Update now'}
      </Button>
      <p role="status">
        {state === 'failed' && 'Connect to the internet to update. Your edits are kept.'}
      </p>
    </div>
  );
}
