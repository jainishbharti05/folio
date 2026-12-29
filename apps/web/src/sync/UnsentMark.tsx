import { useLasting } from '../data/useLasting';
import { useSyncStatus } from '../data/useSyncStatus';
import { SHOW_SYNCING_AFTER_MS } from './sync-label';
import styles from './UnsentMark.module.css';

/** A blue dot beside a note with edits that are only on this device. */
export function UnsentMark({ pageId }: { pageId: string }) {
  const { connection, unsentPages } = useSyncStatus();
  const isUnsent = unsentPages.has(pageId);
  const isLate = useLasting(isUnsent, SHOW_SYNCING_AFTER_MS);
  const isShown = isUnsent && (isLate || connection !== 'online');
  if (!isShown) return null;
  return <span role="img" aria-label="Not synced yet" className={styles.mark} />;
}
