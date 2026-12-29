import { generateRequestDetails } from 'web-push';
import type { PushConfig } from '../config';

export interface PushDevice {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export type PushResult =
  | { type: 'sent' }
  /** The browser unsubscribed. */
  | { type: 'gone' }
  | { type: 'busy'; retryAfterMs: number; error: string }
  /** A mistake in our request or keys. Trying again would not help. */
  | { type: 'refused'; error: string };

export interface PushSender {
  /** Whether a device may name this address. Without a check, the server would call any host. */
  accepts: (endpoint: string) => boolean;
  /** Messages with the same topic replace each other while the device can't be reached. */
  send: (device: PushDevice, payload: string, options: { topic: string }) => Promise<PushResult>;
}

/** Chrome and others, Firefox, Safari, Edge. */
const PUSH_HOSTS =
  /^(fcm\.googleapis\.com|([\w-]+\.)*(push\.services\.mozilla|push\.apple|notify\.windows)\.com)$/;
/** How long the push service keeps a message for a device that is off. */
const KEEP_SECONDS = 24 * 60 * 60;

export function createPushSender(
  { publicKey, privateKey, subject, extraOrigin }: PushConfig,
  { timeoutMs = 10_000 } = {},
): PushSender {
  const accepts = (endpoint: string) => {
    const url = URL.parse(endpoint);
    if (!url) return false;
    if (extraOrigin && url.origin === new URL(extraOrigin).origin) return true;
    return url.protocol === 'https:' && url.port === '' && PUSH_HOSTS.test(url.hostname);
  };

  return {
    accepts,
    send: async ({ endpoint, p256dh, auth }, payload, { topic }) => {
      if (!accepts(endpoint)) return { type: 'refused', error: 'Not a push service' };
      let request;
      try {
        request = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, payload, {
          vapidDetails: { publicKey, privateKey, subject },
          TTL: KEEP_SECONDS,
          urgency: 'high',
          topic,
        });
      } catch (error) {
        return { type: 'refused', error: describe(error) };
      }
      try {
        const response = await fetch(endpoint, {
          method: request.method,
          headers: toHeaders(request.headers),
          body: new Uint8Array(request.body),
          redirect: 'manual',
          signal: AbortSignal.timeout(timeoutMs),
        });
        await response.body?.cancel();
        return readAnswer(response);
      } catch (error) {
        return { type: 'busy', retryAfterMs: 0, error: describe(error) };
      }
    },
  };
}

function readAnswer({ status, ok, headers }: Response): PushResult {
  if (ok) return { type: 'sent' };
  if (status === 404 || status === 410) return { type: 'gone' };
  const error = `Answered ${status}`;
  if (status !== 429 && status < 500) return { type: 'refused', error };
  return { type: 'busy', retryAfterMs: readRetryAfter(headers.get('retry-after')), error };
}

/** The header holds seconds or a date. */
function readRetryAfter(value: string | null): number {
  if (!value) return 0;
  const wait = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
  return Math.max(0, wait) || 0;
}

/** fetch sets the length itself. */
function toHeaders(headers: Record<string, unknown>): Headers {
  const entries = Object.entries(headers).filter(([name]) => name !== 'Content-Length');
  return new Headers(entries.map(([name, value]) => [name, String(value)]));
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
