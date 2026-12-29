import { expect, test, type Page } from '@playwright/test';
import { noteText, signIn, syncStatus, writeNote } from './steps';

function task(page: Page, text: string) {
  return noteText(page).getByRole('checkbox', { name: text, exact: true });
}

function dueButton(page: Page, text: string) {
  return noteText(page).getByRole('button', { name: new RegExp(`: ${text}$`) });
}

async function setDue(page: Page, text: string, day: 'Today' | 'Tomorrow' | 'Next week') {
  await dueButton(page, text).click();
  await page.getByRole('button', { name: day, exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
});

test('a task can be typed, ticked, dated and undone', async ({ page }) => {
  await page.keyboard.type('[] Book the train');
  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(task(page, 'Book the train')).toBeChecked();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(task(page, 'Book the train')).not.toBeChecked();

  await page.keyboard.press('ControlOrMeta+.');
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(dueButton(page, 'Book the train')).toHaveText('Tomorrow');

  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.reload();
  await expect(dueButton(page, 'Book the train')).toHaveText('Tomorrow');
});

test('Enter at the start of a task leaves its date with its text', async ({ page }) => {
  await page.keyboard.type('[] Pack');
  await setDue(page, 'Pack', 'Tomorrow');
  await noteText(page).getByText('Pack').click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await expect(noteText(page).getByRole('checkbox')).toHaveCount(2);
  await expect(dueButton(page, 'Pack')).toHaveText('Tomorrow');
});

test('a copied task has the same date, and changes on its own', async ({ page }) => {
  await page.keyboard.type('[] Pack');
  await setDue(page, 'Pack', 'Tomorrow');
  await noteText(page).getByText('Pack').click();
  await page
    .getByRole('toolbar', { name: 'Formatting' })
    .getByRole('button', { name: 'This block' })
    .click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(dueButton(page, 'Pack')).toHaveText(['Tomorrow', 'Tomorrow']);
  await noteText(page).getByRole('checkbox').first().click();
  await expect(noteText(page).getByRole('checkbox').first()).toBeChecked();
  await expect(noteText(page).getByRole('checkbox').last()).not.toBeChecked();
});

test('a time and a reminder can be set and removed', async ({ page }) => {
  await page.keyboard.type('[] Call Ben');
  await dueButton(page, 'Call Ben').click();
  await page.getByRole('button', { name: 'Next week' }).click();
  await expect(page.getByRole('gridcell', { selected: true })).toBeVisible();
  await page.getByRole('spinbutton', { name: /hour/ }).click();
  await page.keyboard.type('0330PM');
  await page.getByLabel('Reminder').selectOption('1 hour before');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(dueButton(page, 'Call Ben')).toContainText('3:30');
  await dueButton(page, 'Call Ben').click();
  await expect(page.getByLabel('Reminder')).toHaveValue('1h');
  await page.getByRole('button', { name: 'Remove date' }).click();
  await expect(dueButton(page, 'Call Ben')).toHaveText('');
});

test('two dates set offline are both shown until one is chosen', async ({ page, browser }) => {
  await page.keyboard.type('[] Pay the deposit');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const context = await browser.newContext({ storageState: await page.context().storageState() });
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(task(other, 'Pay the deposit')).toBeVisible();

  await page.context().setOffline(true);
  await context.setOffline(true);
  await setDue(page, 'Pay the deposit', 'Tomorrow');
  await setDue(other, 'Pay the deposit', 'Next week');
  await page.context().setOffline(false);
  await context.setOffline(false);

  for (const device of [page, other]) {
    await expect(dueButton(device, 'Pay the deposit')).toHaveAccessibleName(/two dates were set/);
  }
  await dueButton(other, 'Pay the deposit').click();
  await other
    .getByRole('region', { name: 'Two dates' })
    .getByRole('button', { name: 'Tomorrow' })
    .click();
  await expect(other.getByRole('region', { name: 'Two dates' })).toBeHidden();
  await other.getByRole('button', { name: 'Done' }).click();
  for (const device of [page, other]) {
    await expect(
      device.getByRole('button', { name: 'Due Tomorrow: Pay the deposit', includeHidden: true }),
    ).toHaveText('Tomorrow');
  }
  await context.close();
});

function openTasks(page: Page) {
  return page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: /Tasks/ })
    .click();
}

test('Tasks lists what is in the notes, also without a connection', async ({ page }) => {
  await page.keyboard.type('[] Book the train');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Buy a map');
  await setDue(page, 'Book the train', 'Today');
  await page.context().setOffline(true);
  await openTasks(page);

  const main = page.getByRole('main');
  await expect(main.getByRole('list', { name: 'Today' })).toContainText('Book the train');
  await expect(main.getByRole('list', { name: 'No date' })).toContainText('Buy a map');

  await main.getByRole('button', { name: 'Add a due date: Buy a map' }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(main.getByRole('list', { name: 'Today' }).getByRole('listitem')).toHaveCount(2);

  await main.getByRole('checkbox', { name: 'Book the train' }).click();
  await main.getByRole('tab', { name: 'Done' }).click();
  await main.getByRole('link', { name: /Book the train/ }).click();
  await expect(task(page, 'Book the train')).toBeChecked();
  await expect(dueButton(page, 'Buy a map')).toHaveText('Today');
});

test('a task ticked in Tasks changes in a note that is open elsewhere', async ({ page }) => {
  await page.keyboard.type('[] Book the train');
  const other = await page.context().newPage();
  await other.goto('/tasks');
  await other.getByRole('checkbox', { name: 'Book the train' }).click();
  await expect(task(page, 'Book the train')).toBeChecked();
  await expect(syncStatus(page, 'Synced')).toBeVisible();
});

test("Home shows today's tasks", async ({ page }) => {
  await page.keyboard.type('[] Book the train');
  await setDue(page, 'Book the train', 'Today');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('list', { name: "Today's tasks" })).toContainText('Book the train');
});
