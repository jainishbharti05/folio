import type { PushDevice } from '@folio/protocol';
import { BellRing, X } from 'lucide-react';
import { useState } from 'react';
import { pushApi } from '../../data/api';
import { Button, IconButton } from '../../design/Button';
import { useNotice } from '../../design/Notice';
import { usePush } from '../../push/PushProvider';
import { unregister } from '../../push/subscription';
import styles from './DeviceList.module.css';

export function DeviceList({ labelledBy }: { labelledBy: string }) {
  const { devices, thisDeviceId } = usePush();
  if (!devices) return <p className={styles.none}>The list needs a connection.</p>;
  if (devices.length === 0) return <p className={styles.none}>No devices get reminders yet.</p>;
  return (
    <ul className={styles.list} aria-labelledby={labelledBy}>
      {devices.map((device) => (
        <DeviceRow key={device.id} device={device} isThis={device.id === thisDeviceId} />
      ))}
    </ul>
  );
}

function DeviceRow({ device, isThis }: { device: PushDevice; isThis: boolean }) {
  const { refresh } = usePush();
  const showNotice = useNotice();
  const [isBusy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    try {
      await action();
      await refresh();
    } catch {
      showNotice({ text: failure });
    } finally {
      setBusy(false);
    }
  };
  const test = () =>
    run(async () => {
      const result = await pushApi.test(device.id);
      if (result === 'failed') throw new Error('The push service refused the message.');
      if (result === 'gone') {
        showNotice({ text: `${device.label} no longer accepts reminders, so it was removed.` });
      }
    }, `Couldn't send a test to ${device.label}.`);
  const remove = () =>
    run(
      () => (isThis ? unregister() : pushApi.remove(device.id)),
      `Couldn't remove ${device.label}. It still gets reminders.`,
    );

  return (
    <li className={styles.row}>
      <BellRing size={18} aria-hidden />
      <span className={styles.label}>
        {device.label}
        {isThis && <span className={styles.this}>This device</span>}
      </span>
      <Button
        aria-label={`Send a test to ${device.label}`}
        isDisabled={isBusy}
        onPress={() => void test()}
      >
        Send a test
      </Button>
      <IconButton
        label={`Remove ${device.label}`}
        isDisabled={isBusy}
        onPress={() => void remove()}
      >
        <X size={18} aria-hidden />
      </IconButton>
    </li>
  );
}
