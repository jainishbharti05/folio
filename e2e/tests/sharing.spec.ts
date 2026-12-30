import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  createLink,
  createTeam,
  emailOf,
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

const share = (page: Page) => page.getByRole('button', { name: 'Share', exact: true }).click();
const personField = (page: Page) => page.getByRole('combobox', { name: 'Share with' });

test('a note is shared with a person, who is suggested the next time', async ({
  page,
  browser,
}) => {
  test.slow();
  await signIn(page);
  const ben = await (await browser.newContext()).newPage();
  await signIn(ben, 'Ben Roy');
  const email = await emailOf(ben);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await share(page);
  await expect(page.getByText('Only you can open this.')).toBeVisible();
  await personField(page).fill('nobody has this name');
  await expect(page.getByText('Nobody found.')).toBeVisible();
  await personField(page).fill(email);
  // Until the answer comes, the typed address is offered without the name.
  await page.getByRole('option', { name: 'Ben Roy' }).click();
  await page.getByRole('radio', { name: 'Can edit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Share' }).click();
  await expect(page.getByText('Shared with Ben Roy. Can edit.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ben Roy: Can edit' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await sharedNotes(ben).getByRole('link', { name: 'Trip to Hampi' }).click();
  await expect(noteText(ben)).toHaveAttribute('contenteditable', 'true');

  await writeNote(page, 'Budget');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await share(page);
  // With the keyboard alone, and the role that is chosen at first.
  await personField(page).pressSequentially('ro');
  // Other people may have this name too. The one this person shares with is the first.
  await expect(page.getByRole('option').first()).toContainText(email);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('radio', { name: 'Can view' })).toBeFocused();
  await page.getByRole('dialog').getByRole('button', { name: 'Share' }).press('Enter');
  await expect(page.getByRole('button', { name: 'Ben Roy: Can view' })).toBeVisible();
  await expect(sharedNotes(ben).getByRole('link', { name: 'Budget' })).toBeVisible();
});

test('a note waits for someone who has no account yet', async ({ page, browser }) => {
  const email = `sunita-${Date.now()}@clinic.test`;
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await share(page);
  const choose = async () => {
    await personField(page).fill(email);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
  };
  await choose();
  await page.getByRole('button', { name: 'Choose someone else' }).click();
  await expect(personField(page)).toBeFocused();
  await choose();
  await page.getByRole('dialog').getByRole('button', { name: 'Share' }).click();
  await expect(page.getByText("Folio doesn't send emails")).toBeVisible();
  await expect(page.getByText("Hasn't signed in to Folio yet")).toBeVisible();
  const address = await page.getByLabel('Address of the note').inputValue();
  expect(address).toBe(page.url());
  // The button that was pressed is gone, and the keyboard still works.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await share(page);

  // Signed out, the address leads to the sign-in screen, and back to the note after it.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(address);
  await visitor.getByRole('button', { name: 'Continue as Ben Okafor' }).click();
  await expect(visitor.getByRole('heading', { name: "This note isn't here" })).toBeVisible();
  expect(visitor.url()).toBe(address);

  await page.getByRole('button', { name: `${email}: Can view` }).click();
  await page.getByRole('menuitem', { name: 'Remove' }).click();
  await expect(page.getByText("Hasn't signed in to Folio yet")).toBeHidden();
});

test('anyone reads a note with its link, without an account, until it is turned off', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await share(page);
  await page.getByRole('button', { name: 'Create link' }).click();
  const address = await page.getByLabel('Link for anyone').inputValue();
  await page.getByRole('button', { name: 'Done' }).click();

  const context = await browser.newContext({ javaScriptEnabled: false });
  const reader = await context.newPage();
  await reader.goto(address);
  await expect(reader.getByRole('heading', { name: 'Trip to Hampi' })).toBeVisible();
  await expect(reader.getByText('Night train on the 16th')).toBeVisible();
  await noteText(page).getByText('Night train').click();
  await page.keyboard.press('End');
  await page.keyboard.type(', platform 4');
  await expect(async () => {
    await reader.reload();
    await expect(reader.getByText('platform 4')).toBeVisible({ timeout: 500 });
  }).toPass();
  // The browser of someone who uses Folio shows the same page, not the app.
  await page.goto(address);
  await expect(page.getByText('Shared by Asha Rao')).toBeVisible();

  await page.goBack();
  await share(page);
  await expect(page.getByLabel('Link for anyone')).toHaveValue(address);
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByLabel('Link for anyone')).toBeHidden();
  expect((await reader.goto(address))?.status()).toBe(404);
  await expect(reader.getByRole('heading', { name: 'This link no longer works' })).toBeVisible();
});

test.describe('with an answer of its own for the search', () => {
  // WebKit doesn't show tests the requests that pass a service worker.
  test.use({ serviceWorkers: 'block' });

  test('Google contacts are suggested once they are connected', async ({ page }) => {
    // Google can't be reached from a test, so this answers as the server would.
    let googleContacts = 'available';
    const contact = { name: 'Sunita Iyer', email: 'sunita@clinic.test' };
    await page.route('**/api/people/search', (route) =>
      route.fulfill({
        json: { people: googleContacts === 'connected' ? [contact] : [], googleContacts },
      }),
    );
    let asked: unknown;
    await page.route('**/api/auth/link-social', (route) => {
      asked = route.request().postDataJSON();
      googleContacts = 'connected';
      return route.fulfill({ json: { url: page.url(), redirect: false } });
    });
    await signIn(page);
    await writeNote(page, 'Trip to Hampi');
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    await share(page);
    await page.getByRole('button', { name: 'Connect Google contacts' }).click();
    // Google sends people back here, and they go on where they were.
    await expect(page.getByRole('dialog', { name: 'Share "Trip to Hampi"' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect Google contacts' })).toBeHidden();
    expect(asked).toMatchObject({ provider: 'google', callbackURL: new URL(page.url()).pathname });
    await personField(page).fill('sun');
    await expect(page.getByRole('option', { name: 'Sunita Iyer' })).toBeVisible();
  });
});

test('someone who never shared anything with me is suggested by name and by address', async ({
  page,
  browser,
}) => {
  const name = `Kavya ${randomUUID().slice(0, 8)}`;
  const kavya = await (await browser.newContext()).newPage();
  await signIn(kavya, name);
  const email = await emailOf(kavya);
  await signIn(page);
  await writeNote(page, 'Trip to Hampi');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await share(page);
  for (const typed of [name.slice(0, 12), email.slice(0, 12)]) {
    await personField(page).fill('');
    await personField(page).pressSequentially(typed);
    await expect(page.getByRole('option', { name })).toBeVisible();
  }
  await page.getByRole('option', { name }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Share' }).click();
  await expect(page.getByRole('button', { name: `${name}: Can view` })).toBeVisible();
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

test('a link to a team that never existed', async ({ page }) => {
  await signIn(page);
  await createTeam(page, 'Clinic team');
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
