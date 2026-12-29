import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

/**
 * Keeps the app itself on the device, so it opens without a connection. Notes are not its
 * business: they are in IndexedDB, and the page syncs them.
 */
declare const self: ServiceWorkerGlobalScope & {
  /** The build puts the list of the app's files here. */
  __WB_MANIFEST: PrecacheEntry[];
};

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Every address of the app is the same page. The API must always reach the server.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }),
);

// A first visit works offline right away, without a reload.
clientsClaim();

// A new version waits, so it never swaps files under an open note. See update/app-version.ts.
self.addEventListener('message', (event) => {
  if (event.data === 'use-this-version') event.waitUntil(self.skipWaiting());
});
