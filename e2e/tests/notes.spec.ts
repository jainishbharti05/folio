import { expect, test } from '@playwright/test';
import { chooseAction, loseServer, noteText, signIn, titleField, tree, writeNote } from './steps';

test.beforeEach(({ page }) => signIn(page));

test('without a server, notes can be written and are still there after a reload', async ({
  page,
}) => {
  await loseServer(page);
  await writeNote(page, 'Trip to Hampi', '## Trains\nNight train on the 16th');
  await writeNote(page, 'Kitchen');
  await page.reload();

  await tree(page).getByRole('link', { name: 'Trip to Hampi' }).click();
  await expect(titleField(page)).toHaveValue('Trip to Hampi');
  await expect(noteText(page).getByRole('heading', { name: 'Trains', level: 2 })).toBeVisible();
  await expect(noteText(page)).toContainText('Night train on the 16th');
});

test('text typed right before the tab closes is not lost', async ({ page, context }) => {
  await writeNote(page, 'Trip', 'Night train');
  const address = page.url();
  await page.keyboard.type(' on the 16th');
  await page.close({ runBeforeUnload: false });

  const again = await context.newPage();
  await again.goto(address);
  await expect(noteText(again)).toHaveText('Night train on the 16th');
});

test('text is safe even if the browser never got to store it', async ({ page, context }) => {
  await writeNote(page, 'Trip', 'Night train');
  const address = page.url();
  // A transaction that never ends keeps the next edits out of the database.
  await page.evaluate(async () => {
    const [info] = await indexedDB.databases();
    const opening = indexedDB.open(info?.name ?? '');
    await new Promise((resolve) => (opening.onsuccess = resolve));
    const rows = opening.result.transaction('updates', 'readwrite').objectStore('updates');
    const keepBusy = () => {
      rows.count().onsuccess = keepBusy;
    };
    await new Promise((resolve) => (rows.count().onsuccess = resolve));
    keepBusy();
  });
  await page.keyboard.type(' on the 16th');
  await page.close();

  const again = await context.newPage();
  await again.goto(address);
  await expect(noteText(again)).toHaveText('Night train on the 16th');
});

test('two tabs on one note stay the same', async ({ page, context }) => {
  await writeNote(page, 'Trip', 'Night train');
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(noteText(other)).toHaveText('Night train');

  await noteText(other).press('End');
  await other.keyboard.type(' on the 16th');
  await expect(noteText(page)).toHaveText('Night train on the 16th');

  await titleField(page).fill('Trip to Hampi');
  await expect(titleField(other)).toHaveValue('Trip to Hampi');
});

test('undo takes back typing, down to an empty note', async ({ page }) => {
  await writeNote(page, 'Trip', 'Night train');
  await expect(async () => {
    await page.keyboard.press('ControlOrMeta+z');
    await expect(noteText(page)).toHaveText('', { timeout: 100 });
  }).toPass();
  await page.keyboard.type('Bus');
  await expect(noteText(page)).toHaveText('Bus');
});

test('notes can be nested, moved and reordered', async ({ page }) => {
  await writeNote(page, 'Budget');
  await writeNote(page, 'Trip');
  const links = tree(page).getByRole('link');
  await expect(links).toHaveText(['Trip', 'Budget']);

  await chooseAction(page, 'Trip', 'Move down');
  await expect(links).toHaveText(['Budget', 'Trip']);

  await chooseAction(page, 'Budget', 'Move into another note');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('radio', { name: 'Budget' })).toHaveCount(0);
  await dialog.getByRole('radio', { name: 'Trip' }).check();
  await dialog.getByRole('button', { name: 'Move' }).click();
  await expect(links).toHaveText(['Trip', 'Budget']);

  await tree(page).getByRole('button', { name: 'Notes inside Trip' }).click();
  await expect(links).toHaveText(['Trip']);
});

test('deleting a note removes the notes inside, and Undo brings all back', async ({ page }) => {
  await writeNote(page, 'Trip');
  await chooseAction(page, 'Trip', 'New note inside');
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Packing');
  await expect(tree(page).getByRole('link', { name: 'Packing' })).toBeVisible();

  await chooseAction(page, 'Trip', 'Delete');
  await expect(tree(page).getByRole('link')).toHaveCount(0);
  await expect(page).toHaveURL('/notes');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(tree(page).getByRole('link')).toHaveText(['Trip', 'Packing']);
});

test('everything needed to add, nest and delete works from the keyboard', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+Alt+KeyN');
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Trip');

  const actions = tree(page).getByRole('button', { name: 'Actions for Trip' });
  await actions.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'New note inside' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();

  await page.keyboard.press('Enter');
  await page.keyboard.press('d');
  await page.keyboard.press('Enter');
  await expect(tree(page).getByRole('link')).toHaveCount(0);
});
