import { KEEP_DELETED_DAYS } from '@folio/protocol';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How many days a deleted note can still be restored. The last one counts until it is over. */
export function daysLeft(deletedAt: number, now: number): number {
  const passed = Math.max(0, now - deletedAt) / DAY_MS;
  return Math.max(1, Math.ceil(KEEP_DELETED_DAYS - passed));
}
