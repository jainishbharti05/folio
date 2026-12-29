import { expect, test, type Page } from '@playwright/test';
import { loseServer, noteText, signIn, titleField, tree, writeNote } from './steps';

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

test('a note from a newer version asks for an update and is left alone', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip', 'Night train');
  await setSchemaVersion(page, 99);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Update Folio to open this note' })).toBeVisible();

  await setSchemaVersion(page, 1);
  await page.reload();
  await expect(noteText(page)).toHaveText('Night train');
});

test('when the device cannot save, the app says so and then recovers', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const store = IDBObjectStore.prototype as { add: unknown; realAdd?: unknown };
    store.realAdd = store.add;
    store.add = () => {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await page.keyboard.type('Night train');
  await expect(page.getByText('Not saved. This device may be full')).toBeVisible();
  await expect(noteText(page)).toHaveText('Night train');
  await expect(page.getByRole('button', { name: 'Copy text' })).toBeVisible();

  await page.evaluate(() => {
    const store = IDBObjectStore.prototype as { add: unknown; realAdd?: unknown };
    store.add = store.realAdd;
  });
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible({
    timeout: 8_000,
  });
  await page.reload();
  await expect(noteText(page)).toHaveText('Night train');
});

test('signing out asks first, then removes the notes from this device', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  const openDialog = async () => {
    await page.getByRole('button', { name: 'Asha Rao' }).click();
    await page.getByRole('menuitem', { name: 'Sign out' }).click();
  };

  await openDialog();
  const dialog = page.getByRole('dialog', { name: 'Sign out?' });
  await expect(dialog).toContainText('1 note is only on this device');
  await dialog.getByRole('button', { name: 'Stay signed in' }).click();
  await expect(titleField(page)).toHaveValue('Trip');

  await openDialog();
  await dialog.getByRole('button', { name: 'Sign out and delete' }).click();
  await page.getByRole('button', { name: 'Continue as Asha Rao' }).click();
  await expect(page.getByRole('heading', { name: 'Write your first note' })).toBeVisible();
  await expect(tree(page).getByRole('link')).toHaveCount(0);
});

test('signing out without a connection deletes nothing', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
  await loseServer(page);
  await page.getByRole('button', { name: 'Asha Rao' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign out and delete' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Signing out needs a connection. Nothing was deleted.',
  );
  await page.reload();
  await expect(titleField(page)).toHaveValue('Trip');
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
