import { expect, test, type Locator, type Page } from '@playwright/test';
import { drawMarket } from './pictures';
import {
  chooseAction,
  createTeam,
  noteText,
  openTeamForSomeoneElse,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

/** A reader: another browser, without an account and without JavaScript. */
async function openAsReader(page: Page, address: string): Promise<Page> {
  const browser = page.context().browser();
  if (!browser) throw new Error('This page has no browser.');
  const context = await browser.newContext({ javaScriptEnabled: false });
  const reader = await context.newPage();
  await reader.goto(address);
  return reader;
}

function publishDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: /ublish "/ });
}

/** With the dialog, from the note's menu. Returns the address that it shows at the end. */
async function publish(page: Page, title: string, action = 'Publish to blog'): Promise<string> {
  await chooseAction(page, title, action);
  await publishDialog(page)
    .getByRole('button', { name: /^(Rep|P)ublish$/ })
    .click();
  const address = page.getByRole('textbox', { name: 'Address of the post' });
  await expect(address).toHaveValue(/\/p\/.+-[a-z\d]{10}$/);
  const value = await address.inputValue();
  await page.getByRole('button', { name: 'Done' }).click();
  return value;
}

const blogTab = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Blog' });

test('a post stays the same until it is published again, without JavaScript', async ({ page }) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Three days in Hampi', 'We took the night train.');
  const address = await publish(page, 'Three days in Hampi');
  expect(address).toContain('/p/three-days-in-hampi-');
  const reader = await openAsReader(page, address);
  await expect(reader.getByRole('heading', { name: 'Three days in Hampi' })).toBeVisible();
  await expect(reader.getByText('We took the night train.')).toBeVisible();
  await expect(reader.getByText(/^Asha Rao, /)).toBeVisible();

  await noteText(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' It was late.');
  await expect(page.getByRole('button', { name: 'Published, with newer changes' })).toBeVisible();
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await reader.reload();
  await expect(reader.getByText('We took the night train.', { exact: true })).toBeVisible();

  await blogTab(page).click();
  const changed = page.getByRole('region', { name: 'Published, with newer changes' });
  await changed.getByRole('button', { name: 'Republish "Three days in Hampi"' }).click();
  await publishDialog(page).getByRole('button', { name: 'Republish' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(changed).toBeHidden();
  await reader.reload();
  await expect(reader.getByText('We took the night train. It was late.')).toBeVisible();

  await page.getByRole('button', { name: 'Unpublish "Three days in Hampi"' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click();
  await expect(page.getByRole('region', { name: 'Unpublished' })).toBeVisible();
  const gone = await reader.reload();
  expect(gone?.status()).toBe(410);
  await expect(reader.getByText('The author unpublished this post')).toBeVisible();
});

test("the author's address of a post leads everyone else to the published page", async ({
  page,
  browser,
}) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Three days in Hampi', 'We took the night train.');
  const inApp = page.url().replace('/notes/', '/blog/');
  const ben = await (await browser.newContext()).newPage();
  await signIn(ben, 'Ben Roy');
  await ben.goto(inApp);
  await expect(ben.getByRole('heading', { name: "This post isn't here" })).toBeVisible();

  const address = await publish(page, 'Three days in Hampi');
  const stranger = await (await browser.newContext()).newPage();
  for (const reader of [ben, stranger]) {
    await reader.goto(inApp);
    await expect(reader).toHaveURL(address);
    await expect(reader.getByText('We took the night train.')).toBeVisible();
  }
  // The author still gets the editor.
  await page.goto(inApp);
  await expect(noteText(page)).toHaveAttribute('contenteditable', 'true');
});

test('a post opens in a browser that has the app', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Three days in Hampi', 'We took the night train.');
  await publish(page, 'Three days in Hampi');
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await blogTab(page).click();
  const opened = page.context().waitForEvent('page');
  await page.getByRole('link', { name: 'Read "Three days in Hampi"' }).click();
  const post = await opened;
  await expect(post.getByText('We took the night train.')).toBeVisible();
  await expect(post).toHaveTitle('Three days in Hampi');
});

test('images, the preview and the checks', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Market day', 'Awnings.');
  const image = { name: 'market.png', mimeType: 'image/png', buffer: await drawMarket() };
  await page.keyboard.press('Enter');
  const chosen = page.waitForEvent('filechooser');
  await page.keyboard.type('/image');
  await page.getByRole('option', { name: 'Image' }).click();
  await (await chosen).setFiles(image);
  await expect(page.locator('.image img')).toBeVisible();
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  await chooseAction(page, 'Market day', 'Publish to blog');
  const dialog = publishDialog(page);
  await expect(dialog.getByText('1 image without alt text')).toBeVisible();
  const preview = page.frameLocator('iframe[title="Preview of the post"]');
  const isLoaded = (img: Element) => (img as HTMLImageElement).naturalWidth > 0;
  await expect.poll(() => preview.locator('.post-image img').evaluate(isLoaded)).toBe(true);

  await dialog.getByRole('textbox', { name: 'Address' }).fill('Colours of the Market!');
  await dialog.getByRole('button', { name: 'Publish' }).click();
  const field = page.getByRole('textbox', { name: 'Address of the post' });
  await expect(field).toHaveValue(/\/p\/colours-of-the-market-/);
  const reader = await openAsReader(page, await field.inputValue());
  const picture = await reader.locator('.post-image img').getAttribute('src');
  expect((await reader.request.get(picture ?? '')).status()).toBe(200);
});

test('drafts, and publishing without a connection', async ({ page }) => {
  await signIn(page);
  await blogTab(page).click();
  await expect(page.getByRole('button', { name: 'Write a post' })).toBeVisible();
  await writeNote(page, 'Notes on sync', 'Edits are confirmed after the commit.');
  await blogTab(page).click();
  await page.getByRole('button', { name: 'Publish a note' }).click();
  await page.getByRole('searchbox', { name: 'Find a note' }).fill('sync');
  await page
    .getByRole('list', { name: 'Notes' })
    .getByRole('button', { name: 'Notes on sync' })
    .click();
  await publishDialog(page).getByRole('button', { name: 'Save as draft' }).click();
  const drafts = page.getByRole('region', { name: 'Drafts' });
  await expect(drafts.getByRole('link', { name: 'Notes on sync' })).toBeVisible();

  await page.context().setOffline(true);
  await expect(page.getByText('Publishing needs a connection.')).toBeVisible();
  await expect(drafts.getByRole('button', { name: 'Publish "Notes on sync"' })).toBeDisabled();
  await page.context().setOffline(false);
  await drafts.getByRole('button', { name: 'Remove "Notes on sync" from drafts' }).click();
  await expect(drafts).toBeHidden();
  await expect(tree(page).getByRole('link', { name: 'Notes on sync' })).toBeVisible();
});

test('a post is written and published in the blog, without a note', async ({ page }) => {
  test.slow();
  await signIn(page);
  await blogTab(page).click();
  // Writing works offline, like a note.
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Write a post' }).click();
  await expect(titleField(page)).toBeFocused();
  await expect(page).toHaveURL(/\/blog\/[\da-f-]{36}$/);
  await page.keyboard.type('Why we left the cloud');
  await page.keyboard.press('Enter');
  await page.keyboard.type('It started with a bill.');
  const main = page.getByRole('main');
  await main.getByRole('link', { name: 'Blog' }).click();
  const drafts = page.getByRole('region', { name: 'Drafts' });
  await expect(drafts.getByRole('link', { name: 'Why we left the cloud' })).toBeVisible();
  await expect(tree(page).getByRole('link', { name: 'Why we left the cloud' })).toHaveCount(0);
  await page.context().setOffline(false);

  await drafts.getByRole('link', { name: 'Why we left the cloud' }).click();
  await main.getByRole('button', { name: 'Publish', exact: true }).click();
  await publishDialog(page).getByRole('button', { name: 'Publish' }).click();
  const field = page.getByRole('textbox', { name: 'Address of the post' });
  await expect(field).toHaveValue(/\/p\/why-we-left-the-cloud-/);
  const reader = await openAsReader(page, await field.inputValue());
  await expect(reader.getByText('It started with a bill.')).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(main.getByRole('button', { name: 'Published', exact: true })).toBeVisible();

  // Links that only know the page, such as from a task, come out in the blog too.
  const address = page.url();
  await page.goto(address.replace('/blog/', '/notes/'));
  await expect(page).toHaveURL(address);
  await expect(noteText(page)).toContainText('It started with a bill.');

  await main.getByRole('button', { name: 'Actions for Why we left the cloud' }).click();
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page).toHaveURL(/\/blog$/);
  await expect(page.getByText('Why we left the cloud', { exact: true })).toHaveCount(0);
  await expect.poll(async () => (await reader.reload())?.status()).toBe(410);
});

test('only an owner of the team can publish its notes', async ({ page, browser }) => {
  test.slow();
  await signIn(page);
  await createTeam(page, 'Clinic team');
  const ben = await openTeamForSomeoneElse(browser, page, 'Ben Roy');
  await writeNote(page, 'Opening hours', 'Monday to Friday', 'Clinic team');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Publish to blog' }).click();
  await publishDialog(page).getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('textbox', { name: 'Address of the post' })).toBeVisible();

  await ben.goto(page.url());
  await expect(noteText(ben)).toBeVisible();
  await ben.getByRole('main').getByRole('button', { name: 'Actions for Opening hours' }).click();
  await expect(ben.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
  await expect(ben.getByRole('menuitem', { name: /ublish/ })).toHaveCount(0);
  await ben.keyboard.press('Escape');
  await blogTab(ben).click();
  await expect(ben.getByRole('button', { name: 'Write a post' })).toBeVisible();
});
