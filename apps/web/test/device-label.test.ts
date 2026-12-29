import { expect, test } from 'vitest';
import { describeDevice } from '../src/push/device';

const SAFARI = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0';
const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0';

test.each([
  [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME} Safari/537.36`, 0, 'Chrome on Mac'],
  [
    `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/144.0`,
    0,
    'Edge on Windows',
  ],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0', 0, 'Firefox on Linux'],
  [`Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`, 5, 'Chrome on Android'],
  [
    `Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) ${SAFARI} Mobile Safari/604.1`,
    5,
    'Safari on iPhone',
  ],
  [`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Safari/605.1.15`, 0, 'Safari on Mac'],
  // An iPad says that it is a Mac, but no Mac has a touch screen.
  [
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Safari/605.1.15`,
    5,
    'Safari on iPad',
  ],
  ['something new', 0, 'Browser'],
])('%s', (userAgent, maxTouchPoints, label) => {
  expect(describeDevice({ userAgent, maxTouchPoints }).label).toBe(label);
});
