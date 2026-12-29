import { expect, test, type Browser, type Page } from '@playwright/test';
import { chooseAction, noteText, signIn, syncStatus, titleField, tree, writeNote } from './steps';

/** Another browser of the same person, with nothing stored on it yet. */
async function openSecondBrowser(browser: Browser, page: Page): Promise<Page> {
  const { cookies } = await page.context().storageState();
  const context = await browser.newContext({ storageState: { cookies, origins: [] } });
  const second = await context.newPage();
  await second.goto('/');
  return second;
}

const isSynced = (page: Page) => expect(syncStatus(page, 'Synced')).toBeVisible();

test('two browsers, one goes offline and comes back, and no edit is lost', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train');
  await isSynced(page);
  const second = await openSecondBrowser(browser, page);
  await tree(second).getByRole('link', { name: 'Trip' }).click();
  await expect(noteText(second)).toHaveText('Night train');

  await page.context().setOffline(true);
  await expect(syncStatus(page, 'Offline, saved on this device')).toBeVisible();
  await noteText(page).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' on the 16th\nWindow seats');
  await expect(noteText(page).locator('.unsent')).toHaveCount(2);
  await expect(tree(page).getByRole('img', { name: 'Not synced yet' })).toBeVisible();

  await noteText(second).click();
  // The editor puts its own cursor back up to 20 ms after the click. So this looks a little
  // later than the key press, and presses again if the cursor moved away.
  await expect
    .poll(async () => {
      await second.keyboard.press('Home');
      await second.waitForTimeout(50);
      return second.evaluate(() => getSelection()?.anchorOffset);
    })
    .toBe(0);
  await second.keyboard.type('Cheap ');
  await titleField(second).fill('Trip to Hampi');
  await expect(noteText(page)).not.toContainText('Cheap');

  await page.context().setOffline(false);
  for (const browserPage of [page, second]) {
    await expect(noteText(browserPage).locator('p')).toHaveText([
      'Cheap Night train on the 16th',
      'Window seats',
    ]);
    await expect(titleField(browserPage)).toHaveValue('Trip to Hampi');
    await isSynced(browserPage);
    await expect(browserPage.getByRole('img', { name: 'Not synced yet' })).toHaveCount(0);
  }
  await expect(noteText(page).locator('.unsent')).toHaveCount(0);
});

test('a note made offline, and one deleted meanwhile, are right everywhere afterwards', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Old list');
  await isSynced(page);
  const second = await openSecondBrowser(browser, page);
  await expect(tree(second).getByRole('link')).toHaveText(['Old list']);
  await tree(second).getByRole('link', { name: 'Old list' }).click();
  await expect(titleField(second)).toHaveValue('Old list');

  await page.context().setOffline(true);
  await writeNote(page, 'New list', 'Milk');
  await chooseAction(page, 'Old list', 'Delete');
  await page.context().setOffline(false);

  await expect(tree(second).getByRole('link')).toHaveText(['New list']);
  await expect(second.getByRole('heading', { name: "This note isn't here" })).toBeVisible();
  await tree(second).getByRole('link', { name: 'New list' }).click();
  await expect(noteText(second)).toHaveText('Milk');
});

test('the sync status explains itself', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await isSynced(page);
  await page.context().setOffline(true);
  await noteText(page).click();
  await page.keyboard.type('Night train');
  await syncStatus(page, 'Offline, saved on this device').click();
  const details = page.getByRole('dialog', { name: 'Sync details' });
  await expect(details).toContainText('You can keep writing');
  await expect(details.getByRole('link', { name: 'Trip' })).toBeVisible();
  await page.keyboard.press('Escape');

  await page.context().setOffline(false);
  await syncStatus(page, 'Synced').click();
  await expect(details).toContainText('Last synced:');
  await expect(details.getByRole('link')).toHaveCount(0);
});
