import { pushApi } from '../data/api';
import { describeDevice } from './device';
import { chooseRepair, readKnown, saveKnown } from './repair';

/** Gives this browser an address for messages and tells the server. Needs a connection. */
export async function register(publicKey: string): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready;
  // One made for another key, such as after the server got new ones, can't be used any more.
  const old = await pushManager.getSubscription();
  if (old && !hasKey(old, publicKey)) await old.unsubscribe();
  const subscription = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.['p256dh'] || !keys['auth']) {
    throw new Error('The browser gave an incomplete push subscription.');
  }
  const id = await pushApi.register({
    endpoint,
    p256dh: keys['p256dh'],
    auth: keys['auth'],
    label: describeDevice(navigator).label,
  });
  saveKnown({ id, endpoint });
}

/** Stops messages to this browser, here and on the server. */
export async function unregister(): Promise<void> {
  const known = readKnown();
  if (known) await pushApi.remove(known.id);
  await forget();
}

/** Brings this browser and the server back together. Returns whether anything changed. */
export async function repair(publicKey: string, listedIds: readonly string[]): Promise<boolean> {
  const { pushManager } = await navigator.serviceWorker.ready;
  const subscription = await pushManager.getSubscription();
  const isCurrent = subscription && hasKey(subscription, publicKey);
  const action = chooseRepair(readKnown(), isCurrent ? subscription.endpoint : null, listedIds);
  if (action === 'register' && Notification.permission === 'granted') await register(publicKey);
  else if (action !== 'nothing') await forget();
  return action !== 'nothing';
}

async function forget(): Promise<void> {
  saveKnown(null);
  const registration = await navigator.serviceWorker.getRegistration();
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
}

function hasKey(subscription: PushSubscription, publicKey: string): boolean {
  const key = subscription.options.applicationServerKey;
  if (!key) return false;
  const text = btoa(String.fromCharCode(...new Uint8Array(key)));
  return text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '') === publicKey;
}
