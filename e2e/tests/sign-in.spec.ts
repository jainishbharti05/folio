import { codeFor } from '@folio/server/testing';
import { expect, test, type Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { emailOf } from './steps';

const SIGN_IN_PAGES = /^https:\/\/(accounts\.google\.com|github\.com)\//;

/** Stands in for the page where Google or GitHub asks. The server's side is in start-server.ts. */
async function standInFor(page: Page, person: { name: string; email: string }): Promise<void> {
  const code = codeFor({ ...person, id: randomInt(1e9), isVerified: true });
  await page.route(SIGN_IN_PAGES, (route) => {
    const asked = new URL(route.request().url()).searchParams;
    const back = (answer: Record<string, string>) => {
      const query = new URLSearchParams({ state: asked.get('state') ?? '', ...answer });
      return `${asked.get('redirect_uri')}?${query}`.replaceAll('&', '&amp;');
    };
    return route.fulfill({
      contentType: 'text/html',
      body: `<a href="${back({ code })}">Allow</a>
        <a href="${back({ error: 'access_denied' })}">Cancel</a>
        <a href="${back({ code, state: 'forgotten' })}">Too late</a>`,
    });
  });
}

const newEmail = () => `meera-${randomInt(1e9)}@people.example`;

for (const provider of ['Google', 'GitHub']) {
  test(`signing in with ${provider} opens a new account`, async ({ page }) => {
    const email = newEmail();
    await standInFor(page, { name: 'Meera Nair', email });
    await page.goto('/tasks');
    await page.getByRole('button', { name: `Continue with ${provider}` }).click();
    await page.getByRole('link', { name: 'Allow' }).click();
    // Back where they wanted to go, and signed in.
    await expect(page.getByRole('heading', { name: 'Tasks', level: 1 })).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/tasks');
    expect(await emailOf(page)).toBe(email);
  });
}

test('someone who cancels, or takes too long, can try again', async ({ page }) => {
  await standInFor(page, { name: 'Meera Nair', email: newEmail() });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    "Google didn't finish signing you in. Try again.",
  );
  await page.getByRole('button', { name: 'Continue with GitHub' }).click();
  await page.getByRole('link', { name: 'Too late' }).click();
  await expect(page.getByRole('alert')).toHaveText('That took too long to finish. Try again.');
  await page.getByRole('button', { name: 'Continue with GitHub' }).click();
  await page.getByRole('link', { name: 'Allow' }).click();
  await expect(page.getByRole('heading', { name: 'Write your first note' })).toBeVisible();
});
