/**
 * The service worker keeps one version of the app on the device. A new version is downloaded in
 * the background and waits there until the next start, or until somebody asks for it.
 */

const SERVICE_WORKER = '/sw.js';
/** Reloading this soon after the start goes unnoticed. */
const START_MS = 2_000;

/** Call it once when the app starts. */
export async function keepAppOnDevice(): Promise<void> {
  // Without one, the app still works while there is a connection.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.waiting) await switchTo(registration.waiting, reloadUnnoticed);
  else await navigator.serviceWorker.register(SERVICE_WORKER);
}

/**
 * Gets the newest version and starts it. Rejects without a connection, and the old version
 * goes on working.
 */
export async function updateApp(): Promise<void> {
  if (!navigator.onLine) throw new Error('There is no connection.');
  const registration =
    'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  await registration?.update();
  const next = registration?.installing ?? registration?.waiting;
  if (next) await switchTo(next, reload);
  else reload();
}

async function switchTo(worker: ServiceWorker, onSwitched: () => void): Promise<void> {
  await untilInstalled(worker);
  navigator.serviceWorker.addEventListener('controllerchange', onSwitched, { once: true });
  worker.postMessage('use-this-version');
}

function reload(): void {
  window.location.reload();
}

/**
 * Chromium may switch only after the old version has been idle for 30 seconds. Somebody is
 * probably writing by then, so a late reload waits until the tab is in the background.
 */
function reloadUnnoticed(): void {
  if (performance.now() < START_MS || document.hidden) {
    reload();
    return;
  }
  document.addEventListener('visibilitychange', reload, { once: true });
}

function untilInstalled(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === 'installing') return;
      worker.removeEventListener('statechange', check);
      if (worker.state === 'redundant') reject(new Error('The new version did not install.'));
      else resolve();
    };
    worker.addEventListener('statechange', check);
    check();
  });
}
