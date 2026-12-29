import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import {
  isOnDevice,
  loseServer,
  noteText,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

/** Reads or changes the app's database from inside the page, as a newer app version would. */
function setSchemaVersion(page: Page, version: number): Promise<void> {
  return page.evaluate(async (newVersion) => {
    const name = (await indexedDB.databases())[0]?.name;
    if (!name) throw new Error('There is no database.');
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error('The database refused.'));
      });
    const db = await done(indexedDB.open(name));
    const pages = db.transaction('pages', 'readwrite').objectStore('pages');
    for (const row of await done(pages.getAll())) {
      await done(pages.put({ ...row, schemaVersion: newVersion }));
    }
    db.close();
  }, version);
}

async function openSignOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Asha Rao' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

test('a note from a newer version asks for an update and is left alone', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await isOnDevice(page);
  // Offline, because the server knows the real version and would put it back.
  await page.context().setOffline(true);
  await setSchemaVersion(page, 99);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Update Folio to open this note' })).toBeVisible();

  await page.getByRole('button', { name: 'Update now' }).click();
  await expect(page.getByText('Connect to the internet to update.')).toBeVisible();

  await setSchemaVersion(page, 1);
  await page.context().setOffline(false);
  await page.reload();
  await expect(noteText(page)).toHaveText('Night train');
});

test('when the device cannot save, the app says so and then recovers', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.evaluate(() => {
    const store = IDBObjectStore.prototype as { add: unknown; realAdd?: unknown };
    store.realAdd = store.add;
    store.add = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await page.keyboard.type('Night train');
  await expect(syncStatus(page, 'Not saved. This device may be full')).toBeVisible();
  await expect(noteText(page)).toHaveText('Night train');
  await expect(page.getByRole('button', { name: 'Copy text' })).toBeVisible();

  await page.evaluate(() => {
    const store = IDBObjectStore.prototype as { add: unknown; realAdd?: unknown };
    store.add = store.realAdd;
  });
  await expect(syncStatus(page, 'Synced')).toBeVisible({ timeout: 8_000 });
  await page.reload();
  await expect(noteText(page)).toHaveText('Night train');
});

test('signing out removes the notes from this device, and signing in brings them back', async ({
  page,
}) => {
  // Asha's account is shared by all browsers in the run, so the note needs a name of its own.
  const title = `Trip ${randomUUID()}`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as Asha Rao' }).click();
  await writeNote(page, title, 'Night train');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await openSignOut(page);
  const dialog = page.getByRole('dialog', { name: 'Sign out?' });
  await expect(dialog).toContainText('Your notes are synced');
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Continue as Asha Rao' })).toBeVisible();
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await page.getByRole('button', { name: 'Continue as Asha Rao' }).click();
  await tree(page).getByRole('link', { name: title }).click();
  await expect(noteText(page)).toHaveText('Night train');
});

test('signing out with unsynced edits asks first, and deletes nothing offline', async ({
  page,
}) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await loseServer(page);
  await page.context().setOffline(true);
  await noteText(page).click();
  await page.keyboard.type('Night train');
  await openSignOut(page);
  const dialog = page.getByRole('dialog', { name: 'Sign out?' });
  await expect(dialog).toContainText('1 note has edits that are only on this device');
  await dialog.getByRole('button', { name: 'Sign out and delete' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Signing out needs a connection. Nothing was deleted.',
  );
  await dialog.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(noteText(page)).toHaveText('Night train');
});

test('when the session ends on the server, notes still open', async ({ page, context }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await context.clearCookies();
  await page.reload();
  await expect(titleField(page)).toHaveValue('Trip');
  await expect(page.getByText("You've been signed out.")).toBeVisible();
});

test('the first sign-in needs a connection, and the app says so', async ({ page }) => {
  await loseServer(page);
  await page.goto('/');
  await expect(page.getByRole('alert')).toHaveText(
    'Connect to the internet to sign in the first time.',
  );
});
