import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { describeMessage } from './notification';

/**
 * Keeps the app itself on the device, so it opens without a connection, and shows reminders
 * while it is closed. Notes are not its business: they are in IndexedDB, and the page syncs them.
 */
declare const self: ServiceWorkerGlobalScope & {
  /** The build puts the list of the app's files here. */
  __WB_MANIFEST: PrecacheEntry[];
};

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Every address of the app is the same page. The API and published posts come from the server.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/(api|p|s)\//] }),
);

// A first visit works offline right away, without a reload.
clientsClaim();

// A new version waits, so it never swaps files under an open note. See update/app-version.ts.
self.addEventListener('message', (event) => {
  if (event.data === 'use-this-version') event.waitUntil(self.skipWaiting());
});

self.addEventListener('push', (event) => {
  const { title, text, tag, path } = describeMessage(readJson(event.data), {
    now: Date.now(),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  event.waitUntil(
    self.registration.showNotification(title, {
      body: text,
      tag,
      icon: '/icon-192.png',
      data: path,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(openApp(String(event.notification.data)));
});

/** Goes to an open tab if there is one. It moves by itself, so nothing in it is reloaded. */
async function openApp(path: string): Promise<void> {
  const [tab] = await self.clients.matchAll({ type: 'window' });
  if (!tab) {
    await self.clients.openWindow(path);
    return;
  }
  tab.postMessage({ type: 'open', path });
  await tab.focus();
}

function readJson(data: PushMessageData | null): unknown {
  try {
    return data?.json();
  } catch {
    return undefined;
  }
}
