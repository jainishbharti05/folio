import type { ConnectionState, PageState, SaveState } from '@folio/sync-client';
import {
  CloudAlert,
  CloudCheck,
  CloudOff,
  HardDrive,
  RefreshCw,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';

/** Syncing usually takes a few milliseconds. Before this, the words would only flicker. */
export const SHOW_SYNCING_AFTER_MS = 1_500;

export type SyncTone = 'calm' | 'here' | 'problem';

export interface SyncLabel {
  text: string;
  Icon: LucideIcon;
  /** `here` is blue: something may be only on this device. */
  tone: SyncTone;
}

interface SyncSituation {
  save: SaveState;
  connection: ConnectionState;
  progress: PageState;
  /** Syncing has taken longer than anyone would call instant. */
  isLate: boolean;
}

/** The words of docs/design/screens.md. The first line that fits is the most important one. */
export function describeSync({ save, connection, progress, isLate }: SyncSituation): SyncLabel {
  if (save === 'failed') {
    return { text: 'Not saved. This device may be full', Icon: TriangleAlert, tone: 'problem' };
  }
  switch (connection) {
    case 'offline':
      return { text: 'Offline, saved on this device', Icon: CloudOff, tone: 'here' };
    case 'reconnecting':
      return { text: 'Reconnecting, saved on this device', Icon: CloudOff, tone: 'here' };
    case 'signed-out':
      return { text: 'Signed out, saved on this device', Icon: CloudOff, tone: 'here' };
    case 'update-required':
      return { text: 'Update Folio to sync', Icon: CloudAlert, tone: 'here' };
    case 'connecting':
      return { text: 'Saved on this device', Icon: HardDrive, tone: 'here' };
    case 'online':
      if (progress === 'refused') {
        return { text: 'Not synced, saved on this device', Icon: CloudAlert, tone: 'here' };
      }
      return isLate
        ? { text: 'Syncing', Icon: RefreshCw, tone: 'here' }
        : { text: 'Synced', Icon: CloudCheck, tone: 'calm' };
  }
}
