import { expect, test } from '@playwright/test';
import { startAppServer } from './app-server';
import { isOnDevice, noteText, signIn, syncStatus, tree, writeNote } from './steps';

test('the app opens without a connection, keeps edits, and syncs them later', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await isOnDevice(page);

  await page.context().setOffline(true);
  await page.reload();
  await expect(noteText(page)).toHaveText('Night train');
  await noteText(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' on the 16th');
  await page.goto('/');
  await tree(page).getByRole('link', { name: 'Trip' }).click();
  await expect(noteText(page)).toContainText('on the 16th');
  await expect(syncStatus(page, 'Offline, saved on this device')).toBeVisible();

  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
});

test('a new version waits for the next start', async ({ browser }) => {
  const server = await startAppServer();
  const context = await browser.newContext({ baseURL: server.origin });
  let page = await context.newPage();
  try {
    await page.goto('/');
    await expect(page).toHaveTitle('Folio');
    await isOnDevice(page);

    server.release('Folio, next version');
    await page.reload();
    await expect(page).toHaveTitle('Folio');
    const hasNewVersion = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        return Boolean(registration?.waiting);
      });
    await expect.poll(hasNewVersion, { timeout: 10_000 }).toBe(true);

    await page.close();
    page = await context.newPage();
    // Opening it again at once can be too early: the browser is still stopping the old version.
    await page.waitForTimeout(1_000);
    await page.goto('/');
    await expect(page).toHaveTitle('Folio, next version');
  } finally {
    await context.close();
    await server.stop();
  }
});
