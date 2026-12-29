import { createECDH, randomBytes, randomUUID, type ECDH } from 'node:crypto';
import type { Page } from '@playwright/test';
import { decrypt } from 'http_ece';
import { PUSH_ORIGIN } from './ports';

/**
 * A browser's own push service needs the internet and an account with its maker. This gives a
 * page the subscription of a stand-in service instead. All the rest is real: the server
 * encrypts and sends, and the service worker gets what this device decrypts.
 */
export class PushDevice {
  readonly #endpoint = `${PUSH_ORIGIN}/${randomUUID()}`;
  readonly #keys: ECDH = createECDH('prime256v1');
  readonly #auth = randomBytes(16);

  /** Call it before the page loads. */
  async install(page: Page): Promise<void> {
    const subscription = {
      endpoint: this.#endpoint,
      p256dh: this.#keys.generateKeys().toString('base64url'),
      auth: this.#auth.toString('base64url'),
    };
    await page.context().grantPermissions(['notifications']);
    await page.context().addInitScript(({ endpoint, p256dh, auth }) => {
      const STORED = 'test-push-key';
      const read = () => {
        const key = localStorage.getItem(STORED);
        if (!key) return null;
        const bytes = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
        return {
          endpoint,
          options: { applicationServerKey: Uint8Array.from(bytes, (c) => c.charCodeAt(0)).buffer },
          toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
          unsubscribe: () => {
            localStorage.removeItem(STORED);
            return Promise.resolve(true);
          },
        };
      };
      Object.assign(PushManager.prototype, {
        getSubscription: () => Promise.resolve(read()),
        subscribe: ({ applicationServerKey }: { applicationServerKey: string }) => {
          localStorage.setItem(STORED, applicationServerKey);
          return Promise.resolve(read());
        },
      });
      // Headless browsers refuse notifications whatever the test allows.
      Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
      Notification.requestPermission = () => Promise.resolve('granted');
    }, subscription);
  }

  /** What arrived so far, decrypted as a browser would. */
  async messages(): Promise<string[]> {
    const response = await fetch(this.#endpoint);
    const bodies = (await response.json()) as string[];
    return bodies.map((body) =>
      decrypt(Buffer.from(body, 'base64'), {
        version: 'aes128gcm',
        privateKey: this.#keys,
        authSecret: this.#auth.toString('base64url'),
      }).toString(),
    );
  }
}
