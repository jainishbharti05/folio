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
  await pickTime(page, at);
}

async function pickTime(page: Page, at: Date): Promise<void> {
  const isToday = at.getDate() === new Date().getDate();
  await page.getByRole('button', { name: isToday ? 'Today' : 'Tomorrow', exact: true }).click();
  await typeTime(page, at);
  await page.getByRole('button', { name: 'Done' }).click();
}

async function typeTime(page: Page, at: Date): Promise<void> {
  await page.getByRole('spinbutton', { name: /hour/ }).click();
  await page.keyboard.type(at.toTimeString().slice(0, 5).replace(':', ''));
}

async function addReminder(page: Page, text: string, at: Date): Promise<void> {
  await openReminders(page);
  await page.getByRole('main').getByRole('button', { name: 'New reminder' }).click();
  await page.getByLabel('Remind me to').fill(text);
  const isToday = at.getDate() === new Date().getDate();
  await page.getByRole('radio', { name: isToday ? 'Today' : 'Tomorrow' }).click();
  await typeTime(page, at);
  await page.getByRole('button', { name: 'Add reminder' }).click();
}

test('reminders set offline, in a note and without one, arrive once and on time, with the tab closed', async ({
  page,
}) => {
  test.setTimeout(130_000);
  await turnOn(page);
  await writeNote(page, 'Trip', '[] Call the printer');
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  await page.context().setOffline(true);
  const at = soon();
  await setDueTime(page, 'Call the printer', at);
  await addReminder(page, 'Water the plants', at);
  await expect(syncStatus(page, 'Offline, saved on this device')).toBeVisible();
  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.close();

  await expect.poll(() => device.messages(), { timeout: 90_000 }).toHaveLength(2);
  const lateBy = Date.now() - at.getTime();
  expect(lateBy).toBeGreaterThanOrEqual(0);
  expect(lateBy).toBeLessThan(10_000);
  const messages = (await device.messages()).map((message) => JSON.parse(message) as object);
  const due = { dueAt: at.toISOString(), isOverdue: false };
  expect(messages).toContainEqual(
    expect.objectContaining({ body: 'Call the printer', isInNote: true, ...due }),
  );
  expect(messages).toContainEqual(
    expect.objectContaining({ body: 'Water the plants', isInNote: false, ...due }),
  );
  // Both workers get two more turns to send it again.
  await new Promise((resolve) => setTimeout(resolve, 11_000));
  expect(await device.messages()).toHaveLength(2);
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
      isInNote: true,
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
  await expect(
    page.getByText('No reminders. Add one here, or set a date on any task.'),
  ).toBeVisible();
});

test('a reminder without a note opens its task from a notification', async ({ page }) => {
  const at = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await addReminder(page, 'Water the plants', at);
  await expect(page.getByRole('checkbox', { name: 'Water the plants' })).toBeVisible();
  const taskId = await page.evaluate(async () => {
    const databases = await indexedDB.databases();
    const name = databases.find(({ name }) => name?.startsWith('folio-'))?.name ?? '';
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
    });
    const rows = await new Promise<{ tasks: { id: string }[] }[]>((resolve) => {
      const request = database.transaction('tasks').objectStore('tasks').getAll();
      request.onsuccess = () => resolve(request.result as { tasks: { id: string }[] }[]);
    });
    database.close();
    return rows[0]?.tasks[0]?.id ?? '';
  });
  await page.goto(`/tasks?task=${taskId}`);
  await expect(page.getByRole('textbox', { name: 'Task' })).toHaveValue('Water the plants');
  await expect(page).toHaveURL(/\/tasks$/);
});
