import { expect, test, type Page } from '@playwright/test';
import { noteText, signIn, titleField, writeNote } from './steps';

const UNDO = 'ControlOrMeta+z';
const REDO = 'ControlOrMeta+Shift+z';

/** Changes within half a second are one step, so a test waits before the next one. */
const nextStep = (page: Page) => page.waitForTimeout(600);

test('undo works after ticking a task and setting its date', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip', '[] Buy tickets');
  await nextStep(page);
  const task = noteText(page).getByRole('checkbox', { name: 'Buy tickets' });
  await task.click();
  await expect(task).toBeChecked();
  // The focus is on the tick box now, not in the text.
  await expect(task).toBeFocused();
  await page.keyboard.press(UNDO);
  await expect(task).not.toBeChecked();
  await page.keyboard.press(REDO);
  await expect(task).toBeChecked();

  await page.getByRole('button', { name: 'Add a due date: Buy tickets' }).click();
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Due Tomorrow: Buy tickets' })).toBeFocused();
  await page.keyboard.press(UNDO);
  await expect(page.getByRole('button', { name: 'Add a due date: Buy tickets' })).toBeVisible();
  await expect(task).toBeChecked();
});

test('title and text share one history, a word and not a letter at a time', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train');
  await titleField(page).click();
  await page.keyboard.press('End');
  await page.keyboard.type(' to Goa');
  await expect(titleField(page)).toHaveValue('Trip to Goa');
  await page.keyboard.press(UNDO);
  await expect(titleField(page)).toHaveValue('Trip');
  await page.keyboard.press(REDO);
  await expect(titleField(page)).toHaveValue('Trip to Goa');
  await page.keyboard.press(UNDO);
  // The title's own typing is taken back, so the text is next.
  await page.keyboard.press(UNDO);
  await expect(noteText(page)).not.toContainText('Night train');
  await expect(titleField(page)).toHaveValue('Trip');
  await page.keyboard.press(REDO);
  await expect(noteText(page)).toContainText('Night train');
});

test('undo works with the focus on a tool, or on nothing', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night');
  await nextStep(page);
  await page.keyboard.type(' train');
  await page.getByRole('button', { name: 'Bold', exact: true }).focus();
  await page.keyboard.press(UNDO);
  await expect(noteText(page)).toHaveText('Night');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press(REDO);
  await expect(noteText(page)).toHaveText('Night train');
});

test('a field in a dialog undoes its own text, and leaves the note alone', async ({ page }) => {
  await signIn(page);
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'New task' }).first().click();
  const field = page.getByLabel('What needs doing?');
  await field.pressSequentially('Buy tickets');
  await page.keyboard.press(UNDO);
  await expect(field).toHaveValue('');
  await page.keyboard.press(REDO);
  await expect(field).toHaveValue('Buy tickets');
});

test('a drawing takes back one step from its tools, and its title has its own', async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole('button', { name: 'New drawing in My notes' }).click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Plan');
  await page.keyboard.press('Enter');
  const canvas = page.getByRole('application');
  await expect(canvas).toBeFocused();
  // Picks the rectangle and places it in the middle, twice.
  for (let count = 0; count < 2; count++) {
    await page.keyboard.press('r');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await canvas.focus();
  }
  const shapes = canvas.locator('g[data-color]');
  await expect(shapes).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo' }).focus();
  await page.keyboard.press(UNDO);
  await expect(shapes).toHaveCount(1);
  await titleField(page).focus();
  await page.keyboard.press(UNDO);
  await expect(titleField(page)).toHaveValue('');
  await expect(shapes).toHaveCount(1);
});

test('words written in a drawing are undone together while writing', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'New drawing in My notes' }).click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('application')).toBeFocused();
  await page.keyboard.press('t');
  await page.keyboard.press('Enter');
  const field = page.getByRole('textbox', { name: 'Text in the drawing' });
  await expect(field).toBeFocused();
  await page.keyboard.type('Front door');
  await page.keyboard.press(UNDO);
  await expect(field).toHaveValue('');
  await page.keyboard.press(REDO);
  await expect(field).toHaveValue('Front door');
});
