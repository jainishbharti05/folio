import { expect, test } from '@playwright/test';
import {
  goToLineStart,
  noteText,
  openForSomeoneElse,
  openSecondBrowser,
  signIn,
  titleField,
  tree,
  writeNote,
} from './steps';

const alsoHere = 'Also here';

test('two people see each other, and each other’s cursor and selection', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train on the 16th');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy');
  await expect(noteText(ben)).toHaveText('Night train on the 16th');
  await expect(page.getByRole('list', { name: alsoHere })).toHaveText(/Ben Roy/);
  await expect(ben.getByRole('list', { name: alsoHere })).toHaveText(/Asha Rao/);

  // Asha's cursor is still at the end of the line she wrote.
  const cursor = noteText(ben).locator('.other-cursor');
  await expect(cursor).toHaveAttribute('data-name', 'Asha Rao');
  await noteText(ben).click();
  await ben.keyboard.press('ControlOrMeta+a');
  await expect(noteText(page).locator('.other-selection')).toHaveText('Night train on the 16th');

  // The cursor stays with its words while the other person types before it.
  await goToLineStart(ben);
  await ben.keyboard.type('Cheap ');
  await expect(noteText(page).locator('p')).toHaveText(/^Cheap .*Night train on the 16th$/);
  await expect(noteText(page).locator('.other-selection')).toHaveCount(0);

  await titleField(ben).click();
  await expect(noteText(page).locator('.other-cursor')).toHaveCount(0);
  await ben.context().close();
  await expect(page.getByRole('list', { name: alsoHere })).toHaveCount(0);
});

test('going offline empties the list of people, and coming back fills it', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train');
  const second = await openSecondBrowser(browser, page);
  await tree(second).getByRole('link', { name: 'Trip' }).click();
  await expect(page.getByRole('list', { name: alsoHere })).toHaveText(/You, in another window/);
  await page.context().setOffline(true);
  await expect(page.getByRole('list', { name: alsoHere })).toHaveCount(0);
  await expect(second.getByRole('list', { name: alsoHere })).toHaveCount(0);
  await page.context().setOffline(false);
  for (const each of [page, second]) {
    await expect(each.getByRole('list', { name: alsoHere })).toBeVisible();
  }
});
