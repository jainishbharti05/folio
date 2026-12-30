import { expect, test, type Page } from '@playwright/test';
import { signIn, syncStatus } from './steps';

const main = (page: Page) => page.getByRole('main');
const openSection = (page: Page, name: RegExp) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
/** The green + at the top of the sidebar, which comes first. */
const plus = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first();

async function addTask(page: Page, text: string): Promise<void> {
  await main(page).getByRole('button', { name: 'New task' }).click();
  await expect(page.getByLabel('What needs doing?')).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test('+ makes what the section is about', async ({ page }) => {
  await openSection(page, /Tasks/);
  await plus(page, 'New task').click();
  await expect(page.getByRole('dialog', { name: 'New task' })).toBeVisible();
  await page.keyboard.press('Escape');

  await openSection(page, /Reminders/);
  await plus(page, 'New reminder').click();
  await expect(page.getByRole('dialog', { name: 'New reminder' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.keyboard.press('ControlOrMeta+Alt+KeyN');
  await expect(page.getByRole('dialog', { name: 'New reminder' })).toBeVisible();
  await page.keyboard.press('Escape');

  await openSection(page, /Notes/);
  await plus(page, 'New note').click();
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
});

test('a task without a note can be added, changed, deleted and brought back', async ({ page }) => {
  await openSection(page, /Tasks/);
  await addTask(page, 'Buy stamps');
  await main(page).getByRole('button', { name: 'Buy stamps', exact: true }).click();
  await page.getByRole('textbox', { name: 'Task' }).fill('Buy ten stamps');
  await page.getByRole('radio', { name: 'Tomorrow' }).click();
  await page.getByRole('button', { name: 'Save' }).click();
  const due = main(page).getByRole('button', { name: 'Due Tomorrow: Buy ten stamps' });
  await expect(due).toBeVisible();

  await main(page).getByRole('button', { name: 'Buy ten stamps', exact: true }).click();
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(due).toBeHidden();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(due).toBeVisible();

  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.reload();
  await expect(due).toBeVisible();
  await openSection(page, /Home/);
  await expect(page.getByRole('heading', { name: 'Write your first note' })).toBeVisible();
});

test('tasks added offline on two devices are all there afterwards', async ({ page, browser }) => {
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const context = await browser.newContext({ storageState: await page.context().storageState() });
  const other = await context.newPage();
  await other.goto('/tasks');
  await expect(syncStatus(other, 'Synced')).toBeVisible();
  await openSection(page, /Tasks/);

  await page.context().setOffline(true);
  await context.setOffline(true);
  await addTask(page, 'Buy stamps');
  await addTask(other, 'Call Ben');
  await page.context().setOffline(false);
  await context.setOffline(false);

  for (const device of [page, other]) {
    for (const text of ['Buy stamps', 'Call Ben']) {
      await expect(main(device).getByRole('checkbox', { name: text })).toBeVisible();
    }
  }
  await context.close();
});

test('a reminder starts with a time, and needs one', async ({ page }) => {
  await openSection(page, /Reminders/);
  await main(page).getByRole('button', { name: 'New reminder' }).click();
  await page.getByLabel('Remind me to').fill('Water the plants');
  const dialog = page.getByRole('dialog', { name: 'New reminder' });
  await expect(dialog.getByText(/^Reminds you (today|tomorrow)/)).toBeVisible();

  const time = await dialog.getByRole('group', { name: 'Time' }).boundingBox();
  const remove = await dialog.getByRole('button', { name: 'Remove the time' }).boundingBox();
  if (!time || !remove) throw new Error('The time is not there.');
  expect(remove.x).toBeGreaterThanOrEqual(time.x + time.width);

  // Midnight today is over, whatever time the test runs.
  await dialog.getByRole('radio', { name: 'Today' }).click();
  await dialog.getByRole('spinbutton', { name: /hour/ }).click();
  await page.keyboard.type('1200AM');
  await expect(dialog.getByText('That time has passed. Pick a later one.')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Add reminder' })).toBeDisabled();
  await dialog.getByRole('radio', { name: 'Tomorrow' }).click();
  await dialog.getByRole('button', { name: 'Remove the time' }).click();
  await expect(dialog.getByText('Reminds you tomorrow at 9:00')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add reminder' }).click();
  await expect(main(page).getByRole('list', { name: 'Tomorrow' })).toContainText(
    'Water the plants',
  );
  await openSection(page, /Tasks/);
  await expect(main(page).getByRole('checkbox', { name: 'Water the plants' })).toBeVisible();
});

test('any day can be picked, and Enter adds the task', async ({ page }) => {
  await openSection(page, /Tasks/);
  await main(page).getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog', { name: 'New task' });
  await dialog.getByRole('button', { name: 'Pick a date' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('gridcell').getByText('20', { exact: true }).click();
  await expect(dialog.getByRole('button', { name: /20/ })).toBeVisible();
  await dialog.getByLabel('What needs doing?').fill('Renew the passport');
  await page.keyboard.press('Enter');
  await expect(
    main(page).getByRole('button', { name: /^Due .*20.*: Renew the passport$/ }),
  ).toBeVisible();
  await openSection(page, /Reminders/);
  await expect(main(page).getByText(/^No reminders\./)).toBeVisible();
});

test('a new task starts without a date, a time or a reminder', async ({ page }) => {
  await openSection(page, /Tasks/);
  await main(page).getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog', { name: 'New task' });
  const choice = (name: string) => dialog.getByRole('radio', { name, exact: true });
  for (const name of ['No date', 'No time', 'None']) await expect(choice(name)).toBeChecked();

  await choice('Tomorrow').click();
  await expect(choice('No time')).toBeChecked();
  await expect(choice('None')).toBeChecked();
  await expect(dialog.getByText(/^Reminds you/)).toBeHidden();

  // A reminder needs a moment to come, so choosing one also sets a date and a time.
  await choice('No date').click();
  await choice('1 day before').click();
  await expect(choice('No date')).not.toBeChecked();
  await expect(choice('No time')).not.toBeChecked();
  await expect(dialog.getByText(/^Reminds you (today|tomorrow) at/)).toBeVisible();
  await choice('No date').click();
  for (const name of ['No date', 'No time', 'None']) await expect(choice(name)).toBeChecked();
});

test('a message goes away by itself, also after the mouse was on it, or with its button', async ({
  page,
}) => {
  const remove = async (text: string) => {
    await main(page).getByRole('button', { name: text, exact: true }).click();
    await page.getByRole('button', { name: 'Delete' }).click();
  };
  const undo = page.getByRole('button', { name: 'Undo' });
  await openSection(page, /Tasks/);
  await addTask(page, 'Buy stamps');
  await addTask(page, 'Call Ben');

  await remove('Buy stamps');
  await undo.hover();
  await page.mouse.move(5, 5);
  await expect(undo).toBeHidden({ timeout: 10_000 });

  await remove('Call Ben');
  await expect(undo).toBeVisible();
  await page.getByRole('button', { name: 'Close this message' }).click();
  await expect(undo).toBeHidden();
});
