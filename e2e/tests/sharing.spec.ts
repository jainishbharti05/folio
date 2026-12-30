import { expect, test, type Page } from '@playwright/test';
import {
  createLink,
  noteText,
  openForSomeoneElse,
  sharedNotes,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

async function setRole(page: Page, name: string, role: string): Promise<void> {
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await page.getByRole('button', { name: new RegExp(`^${name}: `) }).click();
  await page.getByRole('menuitem', { name: role }).click();
}

test('a note is shared by a link, and the link can be revoked', async ({ page, browser }) => {
  // Ben from the sign-in screen is the same person in every test, who may have notes from earlier runs.
  const title = `Trip ${Date.now()}`;
  await signIn(page);
  await writeNote(page, title, 'Night train on the 16th');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.getByRole('button', { name: 'Share', exact: true }).click();
  await expect(page.getByText('Only you can open this.')).toBeVisible();
  await page.getByRole('button', { name: 'Create link' }).click();
  const address = await page.getByLabel('Address of the new link').inputValue();

  // Before signing in, the link says what it is for.
  const ben = await (await browser.newContext()).newPage();
  // The server learns the title about a second after it was written.
  await expect(async () => {
    await ben.goto(address);
    await expect(ben.getByText('Asha Rao invites you to a note')).toBeVisible();
    await expect(ben.getByRole('heading', { name: title })).toBeVisible({ timeout: 500 });
  }).toPass();
  await ben.getByRole('button', { name: 'Continue as Ben Okafor' }).click();
  await ben.getByRole('button', { name: 'Accept' }).click();
  await expect(noteText(ben)).toContainText('Night train');
  await expect(sharedNotes(ben).getByRole('link', { name: title })).toBeVisible();
  await expect(tree(ben).getByRole('link', { name: title })).toBeHidden();

  await page.getByRole('button', { name: /^Revoke the link/ }).click();
  await expect(page.getByLabel('Links that work')).toBeHidden();
  const late = await (await browser.newContext()).newPage();
  await late.goto(address);
  await expect(late.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
  await expect(late.getByText('Ask Asha Rao for a new one.')).toBeVisible();
  // The access of who joined before doesn't depend on the link.
  await ben.reload();
  await expect(noteText(ben)).toContainText('Night train');
});

test('a viewer reads and follows along, without any way to edit', async ({ page, browser }) => {
  await signIn(page);
  await writeNote(page, 'Website move', '[] Copy the forms');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('See https://example.com/old for the old one.');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy', 'viewer');
  await expect(ben.getByText('View only')).toBeVisible();
  await expect(noteText(ben)).toHaveAttribute('contenteditable', 'false');
  await expect(titleField(ben)).not.toBeEditable();
  await expect(ben.getByRole('toolbar', { name: 'Formatting' })).toBeHidden();
  await expect(ben.getByRole('checkbox', { name: 'Copy the forms' })).toBeDisabled();
  await expect(ben.getByRole('button', { name: /Add a due date/ })).toBeHidden();

  await noteText(page).getByText('See ').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' Until Friday.');
  await expect(noteText(ben)).toContainText('Until Friday.');

  await setRole(page, 'Ben Roy', 'Can edit');
  await expect(ben.getByText('View only')).toBeHidden();
  await noteText(ben).getByText('See ').click();
  await ben.keyboard.press('End');
  await ben.keyboard.type(' Or Monday.');
  await expect(noteText(page)).toContainText('Or Monday.');
});

test('refused edits can be kept as a note of your own', async ({ page, browser }) => {
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy');
  await expect(noteText(ben)).toContainText('Night train');
  await ben.context().setOffline(true);
  await noteText(ben).getByText('Night train').click();
  await ben.keyboard.press('End');
  await ben.keyboard.type('\nBicycles from the station');
  await expect(syncStatus(ben, 'Offline, saved on this device')).toBeVisible();
  await setRole(page, 'Ben Roy', 'Can view');
  await expect(page.getByRole('button', { name: 'Ben Roy: Can view' })).toBeVisible();

  await ben.context().setOffline(false);
  const question = ben.getByRole('dialog', { name: "Some of your edits weren't added" });
  await expect(question).toContainText('You can only view "Trip to Hampi" now.');
  await ben.keyboard.press('Escape');
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Save as my own note' }).click();
  // The shared note is as the others see it.
  await expect(noteText(ben)).toContainText('Night train');
  await expect(noteText(ben)).not.toContainText('Bicycles');
  await ben.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(noteText(ben)).toContainText('Bicycles from the station');
  await expect(noteText(ben)).toHaveAttribute('contenteditable', 'true');
  await expect(tree(ben).getByRole('link', { name: 'Trip to Hampi' })).toBeVisible();
  await expect(noteText(page)).not.toContainText('Bicycles');
});

test('someone who is removed loses the note at once', async ({ page, browser }) => {
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy');
  await expect(noteText(ben)).toContainText('Night train');
  await setRole(page, 'Ben Roy', 'Remove');
  await expect(ben.getByRole('heading', { name: "This note isn't here" })).toBeVisible();
  await expect(sharedNotes(ben)).toBeHidden();
});

test('leaving a note', async ({ page, browser }) => {
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy', 'viewer');
  await ben.getByRole('main').getByRole('button', { name: 'Actions for Trip to Hampi' }).click();
  await ben.getByRole('menuitem', { name: 'Leave this note' }).click();
  await ben.getByRole('button', { name: 'Leave note' }).click();
  await expect(sharedNotes(ben)).toBeHidden();
  await expect(noteText(page)).toContainText('Night train');
});

test('a link that never existed', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const address = await createLink(page, 'viewer');
  await page.goto(`${address.slice(0, -4)}AAAA`);
  await expect(page.getByRole('heading', { name: "This link doesn't work" })).toBeVisible();
});

test('a viewer can look around in a drawing, but not change it', async ({ page, browser }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'New drawing in My notes' }).click();
  const canvas = (who: Page) => who.getByRole('application', { name: 'Canvas' });
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Garden');
  await page.keyboard.press('Enter');
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press('r');
  await page.keyboard.press('Enter');
  await expect(canvas(page)).toHaveAccessibleDescription(/1 rectangle/);
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy', 'viewer');
  await expect(canvas(ben)).toHaveAccessibleDescription(/1 rectangle/);
  await expect(ben.getByRole('toolbar', { name: 'Drawing tools' })).toBeHidden();
  await ben.getByRole('button', { name: 'Zoom in' }).click();
  await ben.keyboard.press('Tab');
  await expect(ben.getByRole('status').getByText('Rectangle, 1 of 1')).toBeAttached();
  await ben.keyboard.press('Delete');
  await ben.keyboard.press('ControlOrMeta+d');
  await expect(canvas(ben)).toHaveAccessibleDescription(/1 rectangle/);
});
