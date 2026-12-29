import type { PushDevice } from '@folio/protocol';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { pushApi } from '../data/api';
import { useNotice } from '../design/Notice';
import { describeDevice } from './device';
import { readKnown } from './repair';
import { register, repair } from './subscription';

export type Reach =
  | 'on'
  | 'off'
  /** The person refused notifications. Only the browser's own settings can change that. */
  | 'blocked'
  /** iPhone and iPad allow them only for apps on the Home Screen. */
  | 'home-screen-first'
  | 'not-supported'
  /** The keys are missing on the server. */
  | 'not-set-up';

export interface Push {
  /** Whether reminders reach this device while the app is closed. */
  reach: Reach;
  /** Everything this person turned on. Null while the server can't be asked. */
  devices: readonly PushDevice[] | null;
  thisDeviceId: string | null;
  /** Call it straight from a click, or the browser won't ask. */
  turnOn: () => Promise<void>;
  refresh: () => Promise<void>;
}

const PushContext = createContext<Push | null>(null);

export function PushProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof pushApi.read>> | null>(null);
  const showNotice = useNotice();
  const [reach, setReach] = useState<Reach>(() => readReach(null));

  const refresh = useCallback(async () => {
    let next = await pushApi.read();
    if (isSupported() && next.publicKey) {
      const ids = next.devices.map(({ id }) => id);
      if (await repair(next.publicKey, ids)) next = await pushApi.read();
    }
    setSettings(next);
    setReach(readReach(next.publicKey));
  }, []);

  useEffect(() => {
    // Without a connection, what this browser remembers is good enough.
    const tryRefresh = () => void refresh().catch(() => undefined);
    // The permission can change in the browser's settings while the app is open.
    const recheck = () => !document.hidden && tryRefresh();
    tryRefresh();
    window.addEventListener('online', tryRefresh);
    document.addEventListener('visibilitychange', recheck);
    return () => {
      window.removeEventListener('online', tryRefresh);
      document.removeEventListener('visibilitychange', recheck);
    };
  }, [refresh]);

  const publicKey = settings?.publicKey ?? null;
  const turnOn = useCallback(async () => {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      await register(publicKey ?? (await requireKey()));
      await refresh();
      showNotice({ text: 'Reminders now reach this device.' });
    }
    setReach(readReach(publicKey));
  }, [publicKey, refresh, showNotice]);

  const push = useMemo<Push>(
    () => ({
      reach,
      devices: settings?.devices ?? null,
      thisDeviceId: reach === 'on' ? (readKnown()?.id ?? null) : null,
      turnOn,
      refresh,
    }),
    [reach, settings, turnOn, refresh],
  );
  return <PushContext value={push}>{children}</PushContext>;
}

export function usePush(): Push {
  const push = use(PushContext);
  if (!push) throw new Error('usePush needs a PushProvider above it.');
  return push;
}

/** The development server has no service worker, so reminders need the built app. */
function isSupported(): boolean {
  return import.meta.env.PROD && 'PushManager' in window && 'serviceWorker' in navigator;
}

function readReach(publicKey: string | null): Reach {
  if (!isSupported()) {
    const { system } = describeDevice(navigator);
    const isApple = system === 'iPhone' || system === 'iPad';
    const isInstalled = window.matchMedia('(display-mode: standalone)').matches;
    return isApple && !isInstalled ? 'home-screen-first' : 'not-supported';
  }
  if (Notification.permission === 'denied') return 'blocked';
  if (Notification.permission === 'granted' && readKnown()) return 'on';
  return publicKey ? 'off' : 'not-set-up';
}

async function requireKey(): Promise<string> {
  const { publicKey } = await pushApi.read();
  if (!publicKey) throw new Error('The server has no key for reminders.');
  return publicKey;
}
