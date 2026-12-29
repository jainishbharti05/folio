const MEGABYTE = 1024 * 1024;

export const SYNC_PATH = '/api/sync';

/** Both sides know these, so the app can explain a refusal before it happens. */
export const LIMITS = {
  /** Everything a device wrote to one page while it was offline is one update. */
  updateBytes: 10 * MEGABYTE,
  documentBytes: 20 * MEGABYTE,
  messagesPerSecond: 100,
} as const;
