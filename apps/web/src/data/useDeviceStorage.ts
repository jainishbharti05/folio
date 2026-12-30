import { useCallback, useEffect, useState } from 'react';

export interface DeviceStorage {
  /** In bytes, as far as the browser says. Null if it doesn't. */
  used: number | null;
  /** The browser promised not to clear it when the disk is full. */
  isKept: boolean;
}

async function readStorage(): Promise<DeviceStorage> {
  // Browsers leave this out on addresses without a secure connection.
  if (!('storage' in navigator)) return { used: null, isKept: false };
  const [{ usage = null }, isKept] = await Promise.all([
    navigator.storage.estimate(),
    navigator.storage.persisted(),
  ]);
  return { used: usage, isKept };
}

/** Undefined until the browser answers. */
export function useDeviceStorage(): DeviceStorage | undefined {
  const [storage, setStorage] = useState<DeviceStorage>();
  const read = useCallback(
    () => readStorage().catch((): DeviceStorage => ({ used: null, isKept: false })),
    [],
  );
  useEffect(() => {
    let left = false;
    void read().then((next) => !left && setStorage(next));
    return () => {
      left = true;
    };
  }, [read]);
  return storage;
}
