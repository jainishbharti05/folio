import { expect, test, type Page } from '@playwright/test';
import { noteText, signIn, syncStatus, tree, writeNote } from './steps';

const rows = (page: Page) => noteText(page).locator('tr');
const cell = (page: Page, row: number, column: number) =>
  rows(page).nth(row).locator('td, th').nth(column);

/** How many cells each row has. */
const shape = (page: Page) =>
  rows(page).evaluateAll((all) => all.map((row) => (row as HTMLTableRowElement).cells.length));

async function changeTable(page: Page, action: string): Promise<void> {
  await page
    .getByRole('toolbar', { name: 'Formatting' })
    .getByRole('button', { name: 'Block type: Table' })
    .click();
  await page.getByRole('menuitem', { name: action }).click();
  await expect(noteText(page)).toBeFocused();
}

/** After an edit from someone else, the editor can put its own cursor back just after a click. */
async function goTo(page: Page, row: number, column: number): Promise<void> {
  const target = cell(page, row, column);
  await expect(async () => {
    await target.click();
    await page.waitForTimeout(50);
    const isThere = target.evaluate((element) =>
      element.contains(getSelection()?.anchorNode ?? null),
    );
    expect(await isThere).toBe(true);
  }).toPass({ timeout: 5_000 });
}

async function insertTable(page: Page): Promise<void> {
  await page.keyboard.type('/table');
  await page.keyboard.press('Enter');
  await expect.poll(() => shape(page)).toEqual([3, 3, 3]);
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
});

test('a table is filled with the keyboard and grows at its end', async ({ page }) => {
  await insertTable(page);
  for (const text of ['Train', 'Leaves', 'Seat']) {
    await page.keyboard.type(text);
    await page.keyboard.press('Tab');
  }
  await page.keyboard.type('Night train');
  await expect(rows(page).first().locator('th')).toHaveText(['Train', 'Leaves', 'Seat']);
  await expect(cell(page, 1, 0)).toHaveText('Night train');

  await cell(page, 2, 2).click();
  await page.keyboard.press('Tab');
  await expect.poll(() => shape(page)).toEqual([3, 3, 3, 3]);
  await page.keyboard.type('Last');
  await expect(cell(page, 3, 0)).toHaveText('Last');

  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.reload();
  await expect(cell(page, 1, 0)).toHaveText('Night train');
  await expect(cell(page, 3, 0)).toHaveText('Last');
});

test('the toolbar inserts a table and changes its rows and columns', async ({ page }) => {
  await page
    .getByRole('toolbar', { name: 'Formatting' })
    .getByRole('button', { name: 'Insert', exact: true })
    .click();
  await page.getByRole('menuitem', { name: 'Table' }).click();
  await expect(noteText(page)).toBeFocused();
  await page.keyboard.type('Train');
  await changeTable(page, 'Add column after');
  await changeTable(page, 'Add row below');
  await expect.poll(() => shape(page)).toEqual([4, 4, 4, 4]);
  await changeTable(page, 'Header row, in use');
  await expect(noteText(page).locator('th')).toHaveCount(0);
  await changeTable(page, 'Header row');
  await expect(noteText(page).locator('th')).toHaveCount(4);

  await cell(page, 1, 1).click();
  await changeTable(page, 'Delete row');
  // The cursor stays in its column.
  await changeTable(page, 'Delete column');
  await expect.poll(() => shape(page)).toEqual([3, 3, 3]);
  await expect(cell(page, 0, 0)).toHaveText('Train');
  // Undo takes back everything done within half a second of each other.
  await page.waitForTimeout(600);
  await changeTable(page, 'Delete table');
  await expect(noteText(page).locator('table')).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(cell(page, 0, 0)).toHaveText('Train');
});

test('the buttons on its edges add a row and a column, ready to write in', async ({ page }) => {
  await insertTable(page);
  await page.keyboard.type('Train');
  await noteText(page).locator('table').hover();
  await page.getByRole('button', { name: 'Add a row' }).click();
  await expect.poll(() => shape(page)).toEqual([3, 3, 3, 3]);
  await expect(noteText(page)).toBeFocused();
  await page.keyboard.type('Bus');
  await expect(cell(page, 3, 0)).toHaveText('Bus');

  await page.getByRole('button', { name: 'Add a column' }).click();
  await expect.poll(() => shape(page)).toEqual([4, 4, 4, 4]);
  await page.keyboard.type('Price');
  await expect(rows(page).first().locator('th').nth(3)).toHaveText('Price');
  await expect(cell(page, 0, 0)).toHaveText('Train');
});

test('a cell keeps to text, whatever is typed in it', async ({ page }) => {
  await insertTable(page);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('- and/or');
  for (const typed of ['# a', '1. b', '[] c', '> d', '--- e', '``` f', '/quote']) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(typed);
  }
  await page.keyboard.press('ControlOrMeta+Shift+8');
  await page.keyboard.press('ControlOrMeta+Alt+1');
  await expect(cell(page, 1, 0).locator(':scope > p')).toHaveCount(8);
  await expect(cell(page, 1, 0)).toContainText('/quote');
  await expect(cell(page, 1, 0).locator(':scope > :not(p)')).toHaveCount(0);
  expect(await shape(page)).toEqual([3, 3, 3]);
  const toolbar = page.getByRole('toolbar', { name: 'Formatting' });
  await expect(toolbar.getByRole('button', { name: 'Insert', exact: true })).toBeDisabled();
});

test('a table copied from a web page keeps its rows', async ({ page }) => {
  await noteText(page).evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData(
      'text/html',
      '<table><tr><th>Day</th><th>Plan</th></tr><tr><td>Fri</td><td><ul><li>Swim</li><li><b>Eat</b> well</li></ul></td></tr></table>',
    );
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await expect.poll(() => shape(page)).toEqual([2, 2]);
  await expect(cell(page, 1, 1).locator('p')).toHaveText(['Swim', 'Eat well']);
  await expect(cell(page, 1, 1).locator('strong')).toHaveText('Eat');
});

test('a column and a row added at the same time fit together, and the table stays that size', async ({
  page,
  browser,
}) => {
  // Many clicks in two browsers. In CI's WebKit each takes over a second.
  test.slow();
  await insertTable(page);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const { cookies } = await page.context().storageState();
  const context = await browser.newContext({ storageState: { cookies, origins: [] } });
  const second = await context.newPage();
  await second.goto('/');
  await tree(second).getByRole('link', { name: 'Trip' }).click();
  await expect(rows(second)).toHaveCount(3);

  await page.context().setOffline(true);
  await context.setOffline(true);
  await cell(page, 0, 2).click();
  await changeTable(page, 'Add column after');
  await cell(second, 2, 0).click();
  await changeTable(second, 'Add row below');
  await page.context().setOffline(false);
  await context.setOffline(false);
  // The new row was made without the new column.
  for (const device of [page, second]) await expect.poll(() => shape(device)).toEqual([4, 4, 4, 3]);

  // Both write on. This is what made the table grow without end.
  for (const text of ['a', 'b', 'c']) {
    for (const device of [page, second]) {
      await goTo(device, 1, device === page ? 0 : 1);
      await device.keyboard.type(text);
    }
  }
  for (const device of [page, second]) {
    await expect(cell(device, 1, 0)).toHaveText(/^[abc]{3}$/);
    await expect(cell(device, 1, 1)).toHaveText(/^[abc]{3}$/);
    await expect(syncStatus(device, 'Synced')).toBeVisible();
    expect(await shape(device)).toEqual([4, 4, 4, 3]);
  }

  // The next change to its rows or columns fills the gap.
  await cell(page, 0, 0).click();
  await changeTable(page, 'Add row below');
  for (const device of [page, second]) {
    await expect.poll(() => shape(device)).toEqual([4, 4, 4, 4, 4]);
  }
  await context.close();
});
