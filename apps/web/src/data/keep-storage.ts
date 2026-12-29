/**
 * Browsers may clear a site's storage when the disk is full. This asks for an exception, once
 * there is something to lose. A no changes nothing, and edits that synced are on the server.
 */
export function askToKeepStorage(): void {
  if (!('storage' in navigator)) return;
  navigator.storage.persist().catch(() => undefined);
}
