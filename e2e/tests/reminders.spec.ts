import { expect, test, type Page } from '@playwright/test';
import { PushDevice } from '../push-device';
import { isOnDevice, noteText, signIn, syncStatus, writeNote } from './steps';

// The real push services can't be used in a test, and only Chromium lets one stand in for them.
test.skip(({ browserName }) => browserName !== 'chromium');

let device: PushDevice;

test.beforeEach(async ({ page }) => {
  device = new PushDevice();
  await device.install(page);
  await signIn(page);
  await isOnDevice(page);
});

async function openReminders(page: Page): Promise<void> {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Reminders' })
    .click();
}

async function turnOn(page: Page): Promise<void> {
  await openReminders(page);
  await page.getByRole('button', { name: 'Turn on notifications' }).click();
  await expect(page.getByText('Reminders now reach this device.')).toBeVisible();
  await expect(page.getByText('This device', { exact: true })).toBeVisible();
}

/** The next full minute that leaves enough time to set it. */
function soon(): Date {
  const at = new Date(Date.now() + 75_000);
  at.setSeconds(0, 0);
  return at;
}

async function setDueTime(page: Page, text: string, at: Date): Promise<void> {
  await noteText(page)
    .getByRole('button', { name: new RegExp(`: ${text}$`) })
    .click();
  const isToday = at.getDate() === new Date().getDate();
  await page.getByRole('button', { name: isToday ? 'Today' : 'Tomorrow', exact: true }).click();
  await page.getByRole('spinbutton', { name: /hour/ }).click();
  await page.keyboard.type(at.toTimeString().slice(0, 5).replace(':', ''));
  await page.getByRole('button', { name: 'Done' }).click();
}

test('a reminder set offline arrives once and on time, with the tab closed', async ({ page }) => {
  test.setTimeout(130_000);
  await turnOn(page);
  await writeNote(page, 'Trip', '[] Call the printer');
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  await page.context().setOffline(true);
  const at = soon();
  await setDueTime(page, 'Call the printer', at);
  await expect(syncStatus(page, 'Offline, saved on this device')).toBeVisible();
  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.close();

  await expect.poll(() => device.messages(), { timeout: 90_000 }).toHaveLength(1);
  const lateBy = Date.now() - at.getTime();
  expect(lateBy).toBeGreaterThanOrEqual(0);
  expect(lateBy).toBeLessThan(10_000);
  const [message = ''] = await device.messages();
  expect(JSON.parse(message)).toMatchObject({
    body: 'Call the printer',
    dueAt: at.toISOString(),
    isOverdue: false,
  });
  // Both workers get two more turns to send it again.
  await new Promise((resolve) => setTimeout(resolve, 11_000));
  expect(await device.messages()).toHaveLength(1);
});

test('a message becomes a notification, and a click on it opens the task', async ({ page }) => {
  await writeNote(page, 'Trip', '[] Call the printer');
  const pageId = new URL(page.url()).pathname.split('/').at(-1);
  await openReminders(page);

  const [worker] = page.context().serviceWorkers();
  if (!worker) throw new Error('There is no service worker.');
  const shown = await worker.evaluate(
    async (data) => {
      const { registration } = self as unknown as { registration: ServiceWorkerRegistration };
      const notifications: { title: string; options?: NotificationOptions }[] = [];
      registration.showNotification = (title, options) => {
        notifications.push({ title, options: options ?? {} });
        return Promise.resolve();
      };
      self.dispatchEvent(new PushEvent('push', { data: JSON.stringify(data) }));
      await Promise.resolve();
      return notifications;
    },
    {
      type: 'reminder',
      tag: 'reminder-1-1',
      body: 'Call the printer',
      pageId,
      taskId: 'task',
      dueAt: '2027-01-08T09:30:00.000Z',
      dueOn: null,
      isOverdue: false,
    },
  );
  expect(shown).toMatchObject([{ title: 'Call the printer', options: { tag: 'reminder-1-1' } }]);

  await worker.evaluate((path) => {
    const click = new Event('notificationclick');
    Object.assign(click, {
      notification: { close: () => undefined, data: path },
      waitUntil: () => undefined,
    });
    self.dispatchEvent(click);
  }, String(shown[0]?.options?.data));
  await expect(page).toHaveURL(new RegExp(`/notes/${pageId}`));
});

test('this device can be tested, removed and signed out', async ({ page }) => {
  await turnOn(page);
  await page.getByRole('button', { name: /^Send a test to/ }).click();
  await expect.poll(() => device.messages()).toHaveLength(1);

  await page.reload();
  await expect(page.getByText('This device', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Remove/ }).click();
  await expect(page.getByText('No devices get reminders yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn on notifications' })).toBeVisible();
});

test('the reminders screen shows what is coming, and one can be turned off there', async ({
  page,
}) => {
  await writeNote(page, 'Trip', '[] Call the printer');
  await noteText(page)
    .getByRole('button', { name: /: Call the printer$/ })
    .click();
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText("This device won't get the reminder")).toBeVisible();
  await page.getByRole('button', { name: 'Turn on notifications' }).click();

  await openReminders(page);
  await expect(page.getByText('This device', { exact: true })).toBeVisible();
  await page.context().setOffline(true);
  const row = page.getByRole('list', { name: 'Tomorrow' }).getByRole('listitem');
  await expect(row).toContainText('9:00');
  await row.getByRole('button', { name: /: Call the printer$/ }).click();
  await page.getByRole('combobox', { name: 'Reminder' }).selectOption('None');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('No reminders. Set one on any task with a date.')).toBeVisible();
});
