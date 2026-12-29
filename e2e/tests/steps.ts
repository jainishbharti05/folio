import { expect, type Page } from '@playwright/test';

export async function signIn(page: Page, name = 'Asha Rao'): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: `Continue as ${name}` }).click();
  await expect(page.getByRole('heading', { name: 'Write your first note' })).toBeVisible();
}

/** Cuts the server off. The app's own files still load; opening them offline comes in week 7. */
export async function loseServer(page: Page): Promise<void> {
  await page.context().route('**/api/**', (route) => route.abort('internetdisconnected'));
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
