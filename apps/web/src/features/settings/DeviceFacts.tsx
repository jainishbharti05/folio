import { useDeviceStorage } from '../../data/useDeviceStorage';
import { useViewer } from '../../tasks/useViewer';
import { formatSize } from './format-size';
import styles from './DeviceFacts.module.css';

/** What Folio takes from this device, and what it reads from it. */
export function DeviceFacts() {
  const storage = useDeviceStorage();
  const { zone } = useViewer();
  return (
    <dl className={styles.facts}>
      <div>
        <dt>Space used</dt>
        <dd>
          {storage && (storage.used === null ? 'Not known' : formatSize(storage.used))}
          <p>
            {storage?.isKept
              ? 'The browser keeps your notes here until you sign out.'
              : 'If the disk gets full, the browser may clear this. Synced notes then load again.'}
          </p>
        </dd>
      </div>
      <div>
        <dt>Time zone</dt>
        <dd>
          {zone.replaceAll('_', ' ')}
          <p>New due dates and reminders use it. It follows this device.</p>
        </dd>
      </div>
    </dl>
  );
}
