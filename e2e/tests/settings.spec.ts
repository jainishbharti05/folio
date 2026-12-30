import { expect, test, type Page } from '@playwright/test';
import {
  chooseAction,
  isOnDevice,
  noteText,
  openForSomeoneElse,
  openSecondBrowser,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

const noteList = (page: Page) => page.getByRole('region', { name: 'All notes' });
const pinned = (page: Page) =>
  noteList(page)
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Pinned' }) });
const theme = (page: Page) => page.evaluate(() => getComputedStyle(document.body).colorScheme);

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Asha Rao' }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

test('a pinned note is first, on every device of its person', async ({ page, browser }) => {
  await writeNote(page, 'Opening hours');
  await writeNote(page, 'Trip to Hampi');
  await expect(noteList(page).getByRole('link', { name: /./ }).first()).toContainText('Trip');
  await chooseAction(page, 'Opening hours', 'Pin to top');
  await expect(pinned(page).getByRole('link')).toHaveText([/Opening hours/]);
  await expect(noteList(page).getByRole('heading', { level: 2 })).toHaveText(['Pinned', 'Today']);

  const second = await openSecondBrowser(browser, page);
  await second.goto('/notes');
  await expect(pinned(second).getByRole('link')).toHaveText([/Opening hours/]);
  await chooseAction(second, 'Opening hours', 'Unpin');
  await expect(pinned(page)).toHaveCount(0);
});

test('someone who can only view a note has a pin of their own', async ({ page, browser }) => {
  await writeNote(page, 'Trip to Hampi');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy', 'viewer');
  await ben.getByRole('main').getByRole('button', { name: 'Actions for Trip to Hampi' }).click();
  await ben.getByRole('menuitem', { name: 'Pin to top' }).click();
  await expect(pinned(ben).getByRole('link')).toHaveText([/Trip to Hampi/]);
  await expect(syncStatus(ben, 'Synced')).toBeVisible();
  await page.reload();
  await expect(noteList(page).getByRole('link', { name: /Trip/ })).toBeVisible();
  await expect(pinned(page)).toHaveCount(0);
});

test('a note deleted a while ago comes back with what was inside', async ({ page, browser }) => {
  await writeNote(page, 'Trip', 'Night train');
  await chooseAction(page, 'Trip', 'New note inside');
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Packing');
  await expect(tree(page).getByRole('link', { name: 'Packing' })).toBeVisible();
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await chooseAction(page, 'Trip', 'Delete');
  await expect(tree(page).getByRole('link')).toHaveCount(0);

  // This one never had the note, so the content comes from the server.
  const second = await openSecondBrowser(browser, page);
  await openSettings(second);
  const deleted = second.getByRole('list', { name: 'Recently deleted' });
  await expect(deleted).toContainText('Trip');
  await expect(deleted).toContainText('My notes, with 1 note inside');
  await expect(deleted).toContainText('30 days left');
  await second.getByRole('button', { name: 'Restore Trip' }).click();
  await expect(deleted.getByRole('listitem')).toHaveCount(0);
  await expect(tree(second).getByRole('link')).toHaveText(['Trip', 'Packing']);
  await second.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(noteText(second)).toContainText('Night train');
  await expect(tree(page).getByRole('link')).toHaveText(['Trip', 'Packing']);
});

test('restoring works offline, after the app was closed, with unsent edits', async ({ page }) => {
  await writeNote(page, 'Trip', 'Night train');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await isOnDevice(page);
  await page.context().setOffline(true);
  await page.keyboard.type(' at nine');
  await chooseAction(page, 'Trip', 'Delete');
  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.reload();
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  await page.context().setOffline(true);
  await openSettings(page);
  await page.getByRole('button', { name: 'Restore Trip' }).click();
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(noteText(page)).toContainText('Night train at nine');
  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
});

test('the theme changes with one press and is remembered', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  expect(await theme(page)).toBe('dark');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
  expect(await theme(page)).toBe('dark');

  await openSettings(page);
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await page.getByRole('radio', { name: 'Match system' }).click();
  await expect(page.getByRole('button', { name: 'Switch to dark theme' })).toBeVisible();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
});

test('a long title does not make the sidebar scroll sideways', async ({ page }) => {
  await writeNote(page, 'A very long title that keeps going well past the edge of any list');
  const button = page.getByRole('button', { name: 'New note in My notes' });
  await expect(button).toBeInViewport({ ratio: 1 });
  const overflow = await tree(page).evaluate(
    ({ parentElement: list }) => list && list.scrollWidth - list.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('on a phone the theme is on Home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.getByRole('main').getByRole('button', { name: 'Switch to dark theme' }).click();
  expect(await theme(page)).toBe('dark');
});
