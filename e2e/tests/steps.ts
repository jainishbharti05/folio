import { accountSchema, createdInviteSchema, INVITE_PATH, type GuestRole } from '@folio/protocol';
import { expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { APP_ORIGIN } from '../ports';

export async function signIn(page: Page, name = 'Asha Rao'): Promise<void> {
  // A new person with this name. The sign-in screen has its own test.
  const response = await page.request.post('/api/test/sign-in', {
    data: { name },
    headers: { origin: APP_ORIGIN },
  });
  expect(response.ok()).toBe(true);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Write your first note' })).toBeVisible();
}

/**
 * Another browser of the same person, with nothing stored on it yet. Tests that answer requests
 * themselves turn service workers off, because WebKit doesn't show them requests that pass one.
 */
export async function openSecondBrowser(
  browser: Browser,
  page: Page,
  options: Pick<BrowserContextOptions, 'serviceWorkers'> = {},
): Promise<Page> {
  const { cookies } = await page.context().storageState();
  const context = await browser.newContext({ ...options, storageState: { cookies, origins: [] } });
  const second = await context.newPage();
  await second.goto('/');
  return second;
}

/** Another person, who the note that is open here is shared with, and who has it open too. */
export async function openForSomeoneElse(
  browser: Browser,
  page: Page,
  name: string,
  role: GuestRole = 'editor',
): Promise<Page> {
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await signIn(other, name);
  const pageId = new URL(page.url()).pathname.split('/')[2];
  const response = await page.request.post(`/api/pages/${pageId}/people`, {
    data: { email: await emailOf(other), role },
    headers: { origin: APP_ORIGIN },
  });
  expect(await response.json()).toEqual({ result: 'added' });
  await expect(sharedNotes(other)).toBeVisible();
  await other.goto(page.url());
  return other;
}

/** The address someone signed in with. */
export async function emailOf(page: Page): Promise<string> {
  return accountSchema.parse(await (await page.request.get('/api/account')).json()).user.email;
}

/** A team with this name, open on its overview. */
export async function createTeam(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'New team' }).filter({ visible: true }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill(name);
  await page.getByRole('button', { name: 'Create team' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Another person, who joined the team that is open here by a link and has it open too. */
export async function openTeamForSomeoneElse(
  browser: Browser,
  page: Page,
  name: string,
  role: GuestRole = 'editor',
): Promise<Page> {
  const other = await (await browser.newContext()).newPage();
  await signIn(other, name);
  await other.goto(await createLink(page, role));
  await other.getByRole('button', { name: 'Accept' }).click();
  await expect(other).toHaveURL(page.url());
  return other;
}

/** The address of a link to the team that is open. The dialog has tests of its own. */
export async function createLink(page: Page, role: GuestRole): Promise<string> {
  const teamId = new URL(page.url()).pathname.split('/')[2];
  const response = await page.request.post(`/api/teams/${teamId}/invites`, {
    data: { role },
    headers: { origin: APP_ORIGIN },
  });
  expect(response.ok()).toBe(true);
  return INVITE_PATH + createdInviteSchema.parse(await response.json()).token;
}

/** Cuts the server off, while the browser still believes that it is online. */
export async function loseServer(page: Page): Promise<void> {
  await page.context().route('**/api/**', (route) => route.abort('internetdisconnected'));
  await page.context().routeWebSocket('**/api/sync', (socket) => socket.close());
}

export function titleField(page: Page) {
  return page.getByRole('textbox', { name: 'Title' });
}

export function noteText(page: Page) {
  return page.getByRole('textbox', { name: 'Note text' });
}

export function tree(page: Page) {
  return notesOf(page, 'My notes');
}

/** The notes of one workspace, in the sidebar. */
export function notesOf(page: Page, place: string) {
  return page.getByRole('navigation', { name: place });
}

export function sharedNotes(page: Page) {
  return page.getByRole('navigation', { name: 'Shared with me' });
}

export async function writeNote(
  page: Page,
  title: string,
  text = '',
  place = 'My notes',
): Promise<void> {
  await notesOf(page, place)
    .getByRole('button', { name: `New note in ${place}` })
    .click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(noteText(page)).toBeFocused();
  if (text) await page.keyboard.type(text);
  await expect(notesOf(page, place).getByRole('link', { name: title })).toBeVisible();
}

/**
 * The editor puts its own cursor back up to 20 ms after a click. So this looks a little later
 * than the key press, and presses again if the cursor moved away.
 */
export async function goToLineStart(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      await page.keyboard.press('Home');
      await page.waitForTimeout(50);
      return page.evaluate(() => getSelection()?.isCollapsed && getSelection()?.anchorOffset);
    })
    .toBe(0);
}

export async function chooseAction(page: Page, title: string, action: string): Promise<void> {
  await tree(page).getByRole('link', { name: title }).hover();
  await tree(page)
    .getByRole('button', { name: `Actions for ${title}` })
    .click();
  await page.getByRole('menuitem', { name: action }).click();
}

/** Clicks what a person sees. The radio button itself is hidden behind it. */
export async function chooseLook(page: Page, name: string): Promise<void> {
  const radio = page.getByRole('radio', { name, exact: true });
  await page.locator('label').filter({ has: radio }).click();
  await expect(radio).toBeChecked();
}

/** What the header says about where the work is. */
export function syncStatus(page: Page, text: string) {
  return page.getByRole('main').getByRole('button', { name: text, exact: true });
}

/** The app's files are on the device, and this page gets them from there. */
export function isOnDevice(page: Page): Promise<unknown> {
  return page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
}
