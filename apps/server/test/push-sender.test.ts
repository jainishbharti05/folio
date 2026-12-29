import { generateVAPIDKeys } from 'web-push';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { createPushSender, type PushSender } from '../src/push/push-sender';
import { deviceKeys, FakePushService } from './fake-push-service';

const keys = generateVAPIDKeys();
const device = deviceKeys();

let service: FakePushService;
let origin: string;
let sender: PushSender;

beforeEach(async () => {
  service = new FakePushService();
  await service.start();
  origin = service.origin;
  sender = createPushSender(
    { ...keys, subject: 'mailto:test@example.com', extraOrigin: origin },
    { timeoutMs: 200 },
  );
});
afterEach(() => service.stop());

function send() {
  return sender.send({ endpoint: `${origin}/device`, ...device }, 'hello', { topic: 'abc' });
}

test('an accepted message', async () => {
  service.answer = { status: 201 };
  expect(await send()).toEqual({ type: 'sent' });
  expect(service.received[0]).toMatchObject({ topic: 'abc', urgency: 'high', ttl: '86400' });
  expect(service.received[0]?.authorization).toMatch(/^vapid /);
});

test.each([404, 410])('%i means the browser unsubscribed', async (status) => {
  service.answer = { status };
  expect(await send()).toEqual({ type: 'gone' });
});

test.each([429, 500, 503])('%i is worth another try', async (status) => {
  service.answer = { status };
  expect(await send()).toEqual({ type: 'busy', retryAfterMs: 0, error: `Answered ${status}` });
});

test('the wait that the service asks for is passed on', async () => {
  service.answer = { status: 429, headers: { 'retry-after': '90' } };
  expect(await send()).toMatchObject({ type: 'busy', retryAfterMs: 90_000 });
});

test('no answer is worth another try', async () => {
  service.answer = 'nothing';
  expect(await send()).toMatchObject({ type: 'busy' });
});

test.each([400, 403, 302])(
  '%i is a mistake of ours, and redirects are not followed',
  async (status) => {
    service.answer = { status, headers: { location: `${origin}/elsewhere` } };
    expect(await send()).toEqual({ type: 'refused', error: `Answered ${status}` });
    expect(service.received).toHaveLength(1);
  },
);

test('only addresses of push services are allowed', () => {
  const production = createPushSender({ ...keys, subject: 'mailto:test@example.com' });
  const allowed = [
    'https://fcm.googleapis.com/fcm/send/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://web.push.apple.com/x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ];
  const refused = [
    `${origin}/device`,
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com:8443/x',
    'https://fcm.googleapis.com.evil.example/x',
    'https://evilpush.apple.com/x',
    'https://169.254.169.254/',
    'nonsense',
  ];
  expect(allowed.filter((endpoint) => !production.accepts(endpoint))).toEqual([]);
  expect(refused.filter((endpoint) => production.accepts(endpoint))).toEqual([]);
});

test('a device with damaged keys is refused, not thrown', async () => {
  service.answer = { status: 201 };
  const broken = { endpoint: `${origin}/device`, p256dh: 'x', auth: 'y' };
  expect(await sender.send(broken, 'hello', { topic: 'abc' })).toMatchObject({ type: 'refused' });
});
