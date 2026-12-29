import { expect, test, type Page } from '@playwright/test';
import { chooseLook, noteText, signIn, titleField, writeNote } from './steps';

test.beforeEach(async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Trip');
});

function toolbar(page: Page) {
  return page.getByRole('toolbar', { name: 'Formatting' });
}

function tool(page: Page, name: string) {
  return toolbar(page).getByRole('button', { name, exact: true });
}

async function chooseFrom(page: Page, menu: string, item: string): Promise<void> {
  await tool(page, menu).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
  await expect(noteText(page)).toBeFocused();
}

/** Puts HTML on the clipboard the way another app would, then pastes it. */
async function pasteHtml(page: Page, html: string): Promise<void> {
  await noteText(page).evaluate((element, content) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/html', content);
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
    );
  }, html);
}

test('the toolbar formats selected text and shows what is on', async ({ page }) => {
  await page.keyboard.type('Night train');
  await page.keyboard.press('ControlOrMeta+a');
  for (const [name, tag] of [
    ['Bold', 'strong'],
    ['Italic', 'em'],
    ['Underline', 'u'],
    ['Strikethrough', 's'],
  ] as const) {
    await tool(page, name).click();
    await expect(tool(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(noteText(page).locator(tag)).toHaveText('Night train');
  }
  await chooseFrom(page, 'Highlight', 'Pink');
  await expect(noteText(page).locator('mark')).toHaveAttribute('data-highlight', 'pink');
  await chooseFrom(page, 'Text colour', 'Violet');
  await expect(noteText(page).locator('[data-text-color=violet]')).toHaveText('Night train');
  await chooseFrom(page, 'Alignment', 'Centre');
  await expect(noteText(page).locator('p')).toHaveCSS('text-align', 'center');

  await tool(page, 'Clear formatting').click();
  await expect(noteText(page).locator('strong, em, u, s, mark, [data-text-color]')).toHaveCount(0);
  await expect(noteText(page).locator('p')).not.toHaveCSS('text-align', 'center');
});

test('formatting is still there after a reload', async ({ page }) => {
  await page.keyboard.type('/callout');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Book early');
  await page.keyboard.press('ControlOrMeta+Shift+h');
  await page.keyboard.type(' or not');
  await expect(page.getByText('Saved on this device', { exact: true })).toBeVisible();
  await page.reload();
  await expect(noteText(page).locator('aside[data-callout]')).toContainText('Book early or not');
  await expect(noteText(page).locator('mark')).toHaveText(' or not');
});

test('the / menu filters, inserts with the keyboard and leaves nothing behind', async ({
  page,
}) => {
  const menu = page.getByRole('listbox', { name: 'Insert a block' });
  await page.keyboard.type('/');
  await expect(menu.getByRole('option')).toHaveCount(11);
  await page.keyboard.type('head');
  await expect(menu.getByRole('option')).toHaveCount(3);
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('option', { name: 'Heading 2' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(noteText(page)).toHaveAttribute('aria-activedescendant', 'slash-menu-heading-2');
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await page.keyboard.type('Trains');
  await expect(noteText(page).getByRole('heading', { level: 2 })).toHaveText('Trains');

  await page.keyboard.press('Enter');
  await page.keyboard.type('/zebra');
  await expect(page.getByText('No block called "zebra"')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('No block called "zebra"')).toBeHidden();
  await expect(noteText(page)).toContainText('/zebra');

  await page.keyboard.type(' and/or');
  await expect(menu).toBeHidden();
});

for (const [typed, selector] of [
  ['/bulleted', 'ul > li'],
  ['/numbered', 'ol > li'],
  ['/quote', 'blockquote > p'],
  ['/callout', 'aside[data-callout] p'],
  ['/code', 'pre > code'],
  ['/toggle', 'summary'],
] as const) {
  test(`${typed} makes a block to write in`, async ({ page }) => {
    await page.keyboard.type(typed);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Words');
    await expect(noteText(page).locator(selector)).toHaveText('Words');
  });
}

test('a toggle opens and closes, and Enter goes from its title to its text', async ({ page }) => {
  await page.keyboard.type('/toggle');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Packing');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Socks');
  await expect(noteText(page).getByText('Socks')).toBeVisible();

  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Afterwards');
  await expect(noteText(page).locator('[data-type=detailsContent] p')).toHaveText(['Socks']);
  await expect(noteText(page).locator(':scope > p').first()).toHaveText('Afterwards');

  const button = noteText(page).getByRole('button', { name: 'Text in this toggle' });
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(noteText(page).getByText('Socks')).toBeHidden();
});

test('links: typed without https, edited, removed, and unsafe ones refused', async ({ page }) => {
  await page.keyboard.type('Booking');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+k');
  const address = page.getByRole('textbox', { name: 'Address' });
  await expect(address).toBeFocused();
  await address.fill('javascript:alert(1)');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toContainText("can't be used as a link");
  await address.fill('example.com/trains');
  await page.keyboard.press('Enter');
  const link = noteText(page).getByRole('link', { name: 'Booking' });
  await expect(link).toHaveAttribute('href', 'https://example.com/trains');
  await expect(noteText(page)).toBeFocused();

  await tool(page, 'Link').click();
  await expect(address).toHaveValue('https://example.com/trains');
  await page.getByRole('button', { name: 'Remove link' }).click();
  await expect(link).toHaveCount(0);
  await expect(noteText(page)).toHaveText('Booking');
});

test('code gets colours and can be copied', async ({ page, context, browserName }) => {
  await page.keyboard.type('/code');
  await page.keyboard.press('Enter');
  await page.keyboard.type('const answer = 42;');
  await expect(noteText(page).locator('.hljs-keyword')).toHaveCount(0);
  await noteText(page).getByRole('combobox', { name: 'Language' }).selectOption('TypeScript');
  await expect(noteText(page).locator('.hljs-keyword')).toHaveText('const');

  test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await noteText(page).getByRole('button', { name: 'Copy' }).click();
  await expect(noteText(page).getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('const answer = 42;');
});

test('blocks move, duplicate and disappear from the keyboard and the toolbar', async ({ page }) => {
  await page.keyboard.type('One\nTwo\nThree');
  const blocks = noteText(page).locator('p');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(blocks).toHaveText(['One', 'Three', 'Two']);
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(blocks).toHaveText(['Three', 'One', 'Two']);
  await page.keyboard.type('!');
  await expect(blocks).toHaveText(['Three!', 'One', 'Two']);
  await page.keyboard.press('Alt+ArrowDown');
  await expect(blocks).toHaveText(['One', 'Three!', 'Two']);

  await chooseFrom(page, 'This block', 'Duplicate');
  await expect(blocks).toHaveText(['One', 'Three!', 'Three!', 'Two']);
  await chooseFrom(page, 'This block', 'Delete block');
  await expect(blocks).toHaveText(['One', 'Three!', 'Two']);

  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await chooseFrom(page, 'This block', 'Delete block');
  await page.keyboard.type('Still works');
  await expect(blocks).toHaveText(['Still works']);
});

async function chooseFromSubmenu(page: Page, submenu: string, item: string): Promise<void> {
  await page.getByRole('menuitem', { name: submenu }).hover();
  // Two submenus have the same colours, so this names the one that must have opened.
  await page.getByRole('menu', { name: submenu }).getByRole('menuitem', { name: item }).click();
}

test('the handle beside a block turns it into another and colours it', async ({ page }) => {
  await page.keyboard.type('One\nTwo');
  await noteText(page).getByText('Two').hover();
  const handle = page.locator('[draggable=true]');
  await expect(handle).toBeVisible();
  await handle.click();
  await chooseFromSubmenu(page, 'Turn into', 'Heading 2');
  await expect(noteText(page).getByRole('heading', { level: 2 })).toHaveText('Two');
  // It would cover the handle of the block above.
  await expect(page.getByRole('toolbar', { name: 'Selected text' })).toBeHidden();

  await noteText(page).getByText('One').hover();
  await handle.click();
  await chooseFromSubmenu(page, 'Highlight', 'Green');
  await expect(noteText(page).locator('mark')).toHaveText('One');
});

test('a block can be dragged by its handle', async ({ page }) => {
  await page.keyboard.type('One\nTwo\nThree');
  await noteText(page).getByText('Three').hover();
  const handle = page.locator('[draggable=true]');
  await expect(handle).toBeVisible();
  await handle.dragTo(noteText(page).getByText('One'), { targetPosition: { x: 5, y: 2 } });
  await expect(noteText(page).locator('p')).toHaveText(['Three', 'One', 'Two']);
});

test('the toolbar can be reached and left with the keyboard', async ({ page }) => {
  await page.keyboard.type('Night train');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Alt+F10');
  await expect(tool(page, 'Block type: Text')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(tool(page, 'Bold')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(noteText(page).locator('strong')).toHaveText('Night train');
  await expect(noteText(page)).toBeFocused();

  await page.keyboard.press('Alt+F10');
  await page.keyboard.press('Escape');
  await expect(noteText(page)).toBeFocused();
});

test('selected text brings up the most used tools', async ({ page }) => {
  await page.keyboard.type('Night train');
  const menu = page.getByRole('toolbar', { name: 'Selected text' });
  await expect(menu).toBeHidden();
  await page.keyboard.press('ControlOrMeta+a');
  await menu.getByRole('button', { name: 'Highlight' }).click();
  await expect(noteText(page).locator('mark')).toHaveText('Night train');
  // For 20 ms after it gets the focus, ProseMirror puts its own selection back.
  await expect(async () => {
    await page.keyboard.press('ArrowRight');
    await expect(menu).toBeHidden({ timeout: 500 });
  }).toPass();
});

test('pasting keeps structure and drops fonts, sizes and scripts', async ({ page }) => {
  await pasteHtml(
    page,
    `<b style="font-weight:normal" id="docs-internal-guid-1">
      <h2 style="font-family:Arial;font-size:30pt">Plan</h2>
      <p><span style="font-weight:700;font-family:Papyrus;color:#ff0000">Bold</span> and
        <a href="https://example.com">a link</a><a href="javascript:alert(1)">, not this</a></p>
      <ul><li><p>First</p></li></ul>
      <script>window.hacked = true</script>
    </b>`,
  );
  const text = noteText(page);
  await expect(text.getByRole('heading', { name: 'Plan', level: 2 })).toBeVisible();
  await expect(text.locator('strong')).toHaveText('Bold');
  await expect(text.getByRole('link')).toHaveText(['a link']);
  await expect(text.locator('li')).toHaveText('First');
  await expect(text.locator('[style*=font], [style*=color]')).toHaveCount(0);
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false);
});

test('cover, icon, font and width are part of the note', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(titleField(other)).toHaveValue('Trip');

  await tool(page, 'Look of this note').click();
  await chooseLook(page, 'Leaves');
  await chooseLook(page, 'Map');
  await chooseLook(page, 'Serif');
  await chooseLook(page, 'Wide');
  await page.keyboard.press('Escape');
  await expect(tool(page, 'Look of this note')).toBeFocused();

  for (const tab of [page, other]) {
    await expect(tab.locator('article')).toHaveAttribute('data-font', 'serif');
    await expect(tab.locator('article')).toHaveAttribute('data-width', 'wide');
    await expect(tab.locator('article .lucide-map')).toBeVisible();
  }
});
