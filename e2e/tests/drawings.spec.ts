import { expect, test, type Page } from '@playwright/test';
import {
  noteText,
  openForSomeoneElse,
  openSecondBrowser,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

const canvas = (page: Page) => page.getByRole('application', { name: 'Canvas' });
/** What a screen reader hears about the drawing. */
const drawingSays = (page: Page, text: string | RegExp) =>
  expect(canvas(page)).toHaveAccessibleDescription(text);

async function newDrawing(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New drawing in My notes' }).click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(canvas(page)).toBeFocused();
}

/** Points are parts of the canvas, so a test works at any size. */
async function drag(
  page: Page,
  from: [number, number],
  to: [number, number],
  { hold = false } = {},
): Promise<void> {
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('There is no canvas.');
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + to[0], box.y + to[1], { steps: 8 });
  if (!hold) await page.mouse.up();
}

const outline = (page: Page) => page.locator('g[data-color] path').first();

test('draw all four kinds, label one, and find them after a reload', async ({ page }) => {
  await signIn(page);
  await newDrawing(page, 'Website move');
  await page.keyboard.press('r');
  await drag(page, [60, 60], [220, 140]);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Visitors');
  await page.keyboard.press('Escape');
  await page.keyboard.press('a');
  await drag(page, [230, 100], [380, 100]);
  await page.keyboard.press('p');
  await drag(page, [60, 200], [220, 260]);
  await page.keyboard.press('t');
  await drag(page, [400, 100], [400, 100]);
  await page.keyboard.type('New host');
  await page.keyboard.press('Escape');
  const description =
    'Drawing with 1 rectangle, 1 arrow, 1 line and 1 text. It says: Visitors, New host.';
  await drawingSays(page, description);

  await page.keyboard.press('ControlOrMeta+z');
  await drawingSays(page, 'Drawing with 1 rectangle, 1 arrow and 1 line. It says: Visitors.');
  await page.getByRole('button', { name: 'Redo' }).click();
  await drawingSays(page, description);

  await page.reload();
  await drawingSays(page, description);
  await expect(page.getByRole('region', { name: 'All notes' })).toContainText('Visitors, New host');
});

test('two people move shapes in one drawing and see each other do it', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await newDrawing(page, 'Plan');
  await page.keyboard.press('r');
  await drag(page, [60, 60], [160, 120]);
  await page.keyboard.press('r');
  await drag(page, [60, 220], [160, 280]);
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy');
  await drawingSays(ben, 'Drawing with 2 rectangles.');

  // Ben sees the first one move before Asha lets go, and her mouse with her name.
  const before = await outline(ben).getAttribute('d');
  await drag(page, [110, 90], [260, 90], { hold: true });
  await expect(outline(ben)).not.toHaveAttribute('d', before ?? '');
  await expect(ben.locator('[data-person]', { hasText: 'Asha Rao' }).last()).toBeVisible();
  // Meanwhile he draws one, which she sees while it isn't finished either.
  await canvas(ben).focus();
  await ben.keyboard.press('r');
  await drag(ben, [300, 200], [400, 280], { hold: true });
  await expect(page.locator('g[data-color]')).toHaveCount(3);
  await drawingSays(page, 'Drawing with 2 rectangles.');

  await page.mouse.up();
  await ben.mouse.up();
  const shapes = (each: Page) =>
    each.locator('g[data-color] path').evaluateAll((all) => all.map((e) => e.getAttribute('d')));
  for (const each of [page, ben]) await drawingSays(each, 'Drawing with 3 rectangles.');
  await expect.poll(async () => await shapes(ben)).toEqual(await shapes(page));

  // Undo takes back only what Ben did.
  await ben.keyboard.press('ControlOrMeta+z');
  await drawingSays(page, 'Drawing with 2 rectangles.');
  expect(await outline(page).getAttribute('d')).not.toBe(before);
});

test('a drawing in a note, offline, and a copy of it that changes on its own', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Website move', 'What points where');
  await page.keyboard.press('Enter');
  await page.context().setOffline(true);
  await page.keyboard.type('/drawing');
  await page.keyboard.press('Enter');
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press('r');
  await drag(page, [200, 60], [330, 140]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(canvas(page)).toHaveCount(0);
  await expect(noteText(page)).toBeFocused();
  await page.keyboard.type('That is all.');
  const drawings = noteText(page).locator('.drawing');
  await expect(drawings).toHaveCount(1);
  await expect(drawings.locator('g[data-color]')).toHaveCount(1);

  // The copy goes through the clipboard into another note.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await writeNote(page, 'Copy');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(drawings.locator('g[data-color]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Edit drawing' }).click();
  await canvas(page).press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+d');
  await drawingSays(page, 'Drawing with 2 rectangles.');

  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const second = await openSecondBrowser(browser, page);
  const count = async (title: string, expected: number) => {
    await tree(second).getByRole('link', { name: title }).click();
    await expect(noteText(second).locator('.drawing g[data-color]')).toHaveCount(expected);
  };
  await count('Copy', 2);
  await count('Website move', 1);
});
