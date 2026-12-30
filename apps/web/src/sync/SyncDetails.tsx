import type { ConnectionState } from '@folio/sync-client';
import { Link } from '@tanstack/react-router';
import { formatEdited } from '../data/format-date';
import { useNotes, usePages } from '../data/NotesProvider';
import { pageTitle } from '../data/page-title';
import { useNow } from '../data/useNow';
import { useWorkspaces } from '../data/workspaces';
import { useSyncStatus } from '../data/useSyncStatus';
import { Button } from '../design/Button';
import { UpdateButton } from '../update/UpdateButton';
import styles from './SyncStatus.module.css';

const SHOWN_NOTES = 5;

const EXPLANATIONS: Record<ConnectionState, string> = {
  connecting: 'Connecting. You can already write.',
  online: 'Connected. Edits sync as you type.',
  offline: 'No connection. You can keep writing, and it syncs when the connection is back.',
  reconnecting: 'The connection dropped. Folio is trying again, and you can keep writing.',
  'signed-out': 'Sign in again to sync. You can keep writing.',
  'update-required':
    'Folio has a new version and needs it to sync. Your edits are safe on this device.',
};

export function SyncDetails() {
  const { sync } = useNotes();
  const { connection, lastSyncedAt, unsentPages, unsentImages } = useSyncStatus();
  const unsent = usePages().filter((page) => unsentPages.has(page.id));
  const hasUnsentTasks = useWorkspaces().some(({ id }) => unsentPages.has(id));
  const now = useNow();
  const canRetry = connection === 'offline' || connection === 'reconnecting';

  return (
    <>
      <p>{EXPLANATIONS[connection]}</p>
      {lastSyncedAt !== null && (
        <p className={styles.soft}>Last synced: {formatEdited(lastSyncedAt, now)}</p>
      )}
      {(unsent.length > 0 || hasUnsentTasks) && (
        <section>
          <h2>Only on this device</h2>
          <ul>
            {hasUnsentTasks && (
              <li>
                <Link to="/tasks">Tasks without a note</Link>
              </li>
            )}
            {unsent.slice(0, SHOWN_NOTES).map((page) => (
              <li key={page.id}>
                <Link to="/notes/$pageId" params={{ pageId: page.id }}>
                  {pageTitle(page)}
                </Link>
              </li>
            ))}
          </ul>
          {unsent.length > SHOWN_NOTES && (
            <p className={styles.soft}>and {unsent.length - SHOWN_NOTES} more</p>
          )}
          {unsentImages.length > 0 && (
            <p className={styles.soft}>
              {unsentImages.length === 1 ? '1 image' : `${unsentImages.length} images`} to upload
            </p>
          )}
        </section>
      )}
      {canRetry && <Button onPress={() => sync.retryNow()}>Try now</Button>}
      {connection === 'update-required' && <UpdateButton />}
    </>
  );
}
