import { expect, test } from '@playwright/test';
import { noteText, signIn, titleField } from './steps';

/** A busy computer draws late. What waits for the next frame then happens long after the key. */
test.beforeEach(async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'New note in My notes' }).click();
  await expect(titleField(page)).toBeFocused();
  await page.evaluate(() => {
    const nextFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      window.setTimeout(() => nextFrame(callback), 1_000);
  });
  await page.keyboard.type('Trip');
  await page.keyboard.press('Enter');
  await expect(noteText(page)).toBeFocused();
});

test('the toolbar keeps the keyboard when frames are late', async ({ page }) => {
  await page.keyboard.type('Night train');
  await page.keyboard.press('Alt+F10');
  const kind = page.getByRole('button', { name: 'Block type: Text' });
  await expect(kind).toBeFocused();
  await page.waitForTimeout(1_500);
  await expect(kind).toBeFocused();
});

test('a new drawing stays open when frames are late', async ({ page }) => {
  await page.keyboard.type('/drawing');
  await page.keyboard.press('Enter');
  const canvas = page.getByRole('application', { name: 'Canvas' });
  await expect(canvas).toBeFocused();
  await page.waitForTimeout(1_500);
  await expect(canvas).toBeFocused();
});
