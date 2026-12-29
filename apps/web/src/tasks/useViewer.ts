import { useMemo } from 'react';
import type { Viewer } from '../data/task-dates';
import { useNow } from '../data/useNow';

/** This device's time and zone, for putting dates into words. */
export function useViewer(): Viewer {
  const now = useNow();
  return useMemo(() => ({ now, zone: deviceZone() }), [now]);
}

export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
