/**
 * The service worker keeps one version of the app on the device. A new version is downloaded in
 * the background and waits there until the next start, or until somebody asks for it.
 */

const SERVICE_WORKER = '/sw.js';

/** Call it once when the app starts. */
export async function keepAppOnDevice(): Promise<void> {
  // Without one, the app still works while there is a connection.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration();
  if (registration?.waiting) await switchTo(registration.waiting);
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
  if (next) await switchTo(next);
  else window.location.reload();
}

async function switchTo(worker: ServiceWorker): Promise<void> {
  await untilInstalled(worker);
  navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), {
    once: true,
  });
  worker.postMessage('use-this-version');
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
