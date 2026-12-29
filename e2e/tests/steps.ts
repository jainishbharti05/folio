import { expect, type Page } from '@playwright/test';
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
  return page.getByRole('navigation', { name: 'My notes' });
}

export async function writeNote(page: Page, title: string, text = ''): Promise<void> {
  await page.getByRole('button', { name: 'New note', exact: true }).first().click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(noteText(page)).toBeFocused();
  if (text) await page.keyboard.type(text);
  await expect(tree(page).getByRole('link', { name: title })).toBeVisible();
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
