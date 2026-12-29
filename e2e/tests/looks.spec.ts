import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { signIn, titleField, writeNote } from './steps';

const WIDTHS = [390, 768, 1024, 1440];

/** No sideways scrolling and no accessibility problems, at every width in both themes. */
async function checkScreen(page: Page, name: string): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of WIDTHS) {
      const where = `${name}, ${colorScheme}, ${width} px`;
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, where).toBeLessThanOrEqual(0);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(
        violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join('\n')}`),
        where,
      ).toEqual([]);

      const folder = process.env['SCREENSHOTS'];
      if (folder) await page.screenshot({ path: `${folder}/${name}-${colorScheme}-${width}.png` });
    }
  }
}

test('sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Continue as Asha Rao' })).toBeVisible();
  await checkScreen(page, 'sign-in');
});

test('home and notes, empty and full', async ({ page }) => {
  test.slow();
  await signIn(page);
  await checkScreen(page, 'home-empty');

  await writeNote(page, 'Kitchen measurements', 'Window wall 2.84 m. Door swings in.');
  await writeNote(page, 'A very long title that keeps going well past the edge of any list');
  await writeNote(
    page,
    'Trip to Hampi',
    'Ask **Ben** about the `bicycles`.\n## Trains\n- Night train on the 16th\nBack on the 19th\n\n> Book early.\nIt fills up.',
  );
  await checkScreen(page, 'note');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Pick up where you left off' })).toBeVisible();
  await checkScreen(page, 'home');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Notes' }).click();
  await checkScreen(page, 'notes-list');
});

test('a phone can write a note and go back to the list', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Notes' }).click();
  await page
    .getByRole('region', { name: 'All notes' })
    .getByRole('button', { name: 'New note' })
    .click();
  await titleField(page).fill('Trip');
  await page.getByRole('link', { name: 'Back to all notes' }).click();
  await expect(page.getByRole('link', { name: /Trip/ })).toBeVisible();
});
