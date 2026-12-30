import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PushDevice } from '../push-device';
import { drawMarket } from './pictures';
import {
  chooseAction,
  chooseLook,
  createLink,
  createTeam,
  noteText,
  openForSomeoneElse,
  openSecondBrowser,
  openTeamForSomeoneElse,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

const WIDTHS = [390, 768, 1024, 1440];

/** No sideways scrolling and no accessibility problems, at every width in both themes. */
async function checkScreen(page: Page, name: string, popup = false): Promise<void> {
  // Eight looks at a screen take over ten seconds in CI's WebKit, so each screen brings its own time.
  test.setTimeout(test.info().timeout + 20_000);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of WIDTHS) {
      const where = `${name}, ${colorScheme}, ${width} px`;
      await page.setViewportSize({ width, height: 900 });
      // Popups move a moment after the window changes size.
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), where)
        .toBeLessThanOrEqual(0);
      // Popups are drawn after the page's landmarks, which is right for them.
      const axe = new AxeBuilder({ page }).disableRules(popup ? ['region'] : []);
      const { violations } = await axe.analyze();
      expect(
        violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join('\n')}`),
        where,
      ).toEqual([]);

      const folder = process.env['SCREENSHOTS'];
      if (!folder) continue;
      const path = `${folder}/${name}-${colorScheme}-${width}.png`;
      await page.screenshot({ path, fullPage: true });
    }
  }
}

test('sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Continue as Asha Rao' })).toBeVisible();
  await checkScreen(page, 'sign-in');
});

test('home and notes, empty and full', async ({ page }) => {
  test.slow();
  await signIn(page);
  await checkScreen(page, 'home-empty');

  await writeNote(page, 'Kitchen measurements', 'Window wall 2.84 m. Door swings in.');
  await writeNote(page, 'A very long title that keeps going well past the edge of any list');
  await writeNote(
    page,
    'Trip to Hampi',
    'Ask **Ben** about the `bicycles`.\n## Trains\n- Night train on the 16th\nBack on the 19th\n\n> Book early.\nIt fills up.',
  );
  await checkScreen(page, 'note');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Home' }).click();
  await expect(page.getByRole('heading', { name: 'Pick up where you left off' })).toBeVisible();
  await checkScreen(page, 'home');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Notes' }).click();
  await checkScreen(page, 'notes-list');
});

test('pinned notes and settings', async ({ page }) => {
  test.slow();
  await signIn(page);
  await page.goto('/settings');
  await expect(page.getByText(/^Nothing here/)).toBeVisible();
  await checkScreen(page, 'settings-empty');
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const title of ['Kitchen measurements', 'Old rota', 'Trip to Hampi', 'Website move']) {
    await writeNote(page, title, 'Not much here yet.');
  }
  await writeNote(page, 'A very long title that keeps going well past the edge of any list');
  await chooseAction(page, 'Kitchen measurements', 'Pin to top');
  await checkScreen(page, 'notes-pinned');
  await page.setViewportSize({ width: 1440, height: 900 });
  await chooseAction(page, 'Trip to Hampi', 'New note inside');
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Packing');
  await expect(tree(page).getByRole('link', { name: 'Packing' })).toBeVisible();
  await chooseAction(page, 'Old rota', 'Delete');
  await chooseAction(page, 'Trip to Hampi', 'Delete');
  await chooseAction(page, 'A very long title', 'Delete');
  await page.getByRole('button', { name: 'Close this message' }).click();
  await page.getByRole('button', { name: 'Asha Rao' }).click();
  await checkScreen(page, 'account-menu', true);
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page.getByRole('list', { name: 'Recently deleted' })).toContainText('Old rota');
  await checkScreen(page, 'settings');
});

test('a note with every kind of formatting', async ({ page }) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Website move');
  const insert = async (query: string, text: string) => {
    await page.keyboard.type(query);
    await page.keyboard.press('Enter');
    await page.keyboard.type(text);
  };
  await page.keyboard.type('The old host stops at the end of January, including ');
  await page.keyboard.press('ControlOrMeta+Shift+h');
  await page.keyboard.type('the booking page');
  await page.keyboard.press('ControlOrMeta+Shift+h');
  await page.keyboard.type('.\n');
  await insert('/callout', 'Keep the old address alive until March.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await insert('/toggle', 'Who to ask');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Sunita, in the evening');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('```typescript ');
  await page.keyboard.type('// Seconds\nconst ttl: number = 300;\nexport const host = "new";');
  await expect(page.locator('.hljs-keyword').first()).toBeVisible();
  const formatting = page.getByRole('toolbar', { name: 'Formatting' });
  await formatting.getByRole('button', { name: 'Look of this note' }).click();
  await chooseLook(page, 'Globe');
  await checkScreen(page, 'look-menu', true);
  await page.keyboard.press('Escape');
  await checkScreen(page, 'formatting');

  await writeNote(page, 'Trains');
  await insert('/table', 'Train');
  for (const text of ['Leaves', 'Arrives', 'Hampi Express', '22:00', '07:35 the next morning']) {
    await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
  await noteText(page).locator('table').hover();
  await checkScreen(page, 'table');
  await formatting.getByRole('button', { name: 'Block type: Table' }).click();
  await checkScreen(page, 'table-menu', true);
  await page.keyboard.press('Escape');

  await writeNote(page, 'Ideas');
  await page.keyboard.type('/');
  await expect(page.getByRole('listbox', { name: 'Insert a block' })).toBeVisible();
  await checkScreen(page, 'slash-menu', true);
});

test('tasks and the date picker', async ({ page }) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Website move', '[] Copy the patient forms across');
  await page.keyboard.press('ControlOrMeta+Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Lower the DNS time before Friday, so the switch is quick for everyone');
  await page.keyboard.press('ControlOrMeta+.');
  await page.getByRole('button', { name: 'Next week' }).click();
  await checkScreen(page, 'due-picker', true);
  await page.keyboard.press('Escape');
  await checkScreen(page, 'tasks-in-note');

  await page.goto('/tasks');
  await expect(page.getByRole('heading', { name: 'Next week' })).toBeVisible();
  await checkScreen(page, 'tasks');
});

test('someone else in the same note', async ({ page, browser }) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th\nBicycles from the station');
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy');
  await noteText(ben).getByText('Night train').dblclick();
  await expect(noteText(page).locator('.other-selection')).toBeVisible();
  await checkScreen(page, 'someone-else');
});

test.describe('with an answer of its own for the search', () => {
  // WebKit doesn't show tests the requests that pass a service worker.
  test.use({ serviceWorkers: 'block' });

  test('sharing a note', async ({ page, browser }) => {
    test.slow();
    await signIn(page);
    await writeNote(
      page,
      'Website move',
      'The old host stops at the end of January.\n[] Copy the patient forms across\n',
    );
    await page.keyboard.press('Enter');
    await page.keyboard.type('```bash dig example.com');
    await expect(syncStatus(page, 'Synced')).toBeVisible();
    const share = () => page.getByRole('button', { name: 'Share', exact: true }).click();
    await share();
    await expect(page.getByText('Only you can open this.')).toBeVisible();
    await checkScreen(page, 'share-dialog-empty', true);
    const personField = page.getByRole('combobox', { name: 'Share with' });
    await personField.fill('sunita@clinic.test');
    await page.getByRole('option', { name: 'sunita@clinic.test' }).click();
    await checkScreen(page, 'share-choose-role', true);
    await page.getByRole('dialog').getByRole('button', { name: 'Share' }).click();
    await expect(page.getByText("Folio doesn't send emails")).toBeVisible();
    await checkScreen(page, 'share-waiting', true);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 1280, height: 900 });
    const ben = await openForSomeoneElse(browser, page, 'Ben Roy', 'viewer');
    await expect(ben.getByText('View only')).toBeVisible();
    await expect(noteText(ben)).toContainText('The old host');
    await checkScreen(ben, 'view-only');
    const contact = (name: string, email: string) => ({ name, email });
    await page.route('**/api/people/search', (route) =>
      route.fulfill({
        json: {
          people: [
            contact('Sushil Menon', 'sushil.menon@clinic.test'),
            contact(
              'Susan Whitcombe-Featherstonehaugh',
              'susan.whitcombe-featherstonehaugh@clinic.test',
            ),
            contact('', 'suppliers@clinic.test'),
          ],
          googleContacts: 'available',
        },
      }),
    );
    await share();
    await page.getByRole('button', { name: 'Create link' }).click();
    const address = await page.getByLabel('Link for anyone').inputValue();
    await checkScreen(page, 'share-dialog', true);
    await personField.fill('su');
    await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(3);
    await checkScreen(page, 'share-suggestions', true);
    await page.keyboard.press('Escape');
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto(address);
    await expect(visitor.getByText('Shared by Asha Rao')).toBeVisible();
    await checkScreen(visitor, 'shared-note');

    await page.getByRole('button', { name: /^Ben Roy: / }).click();
    await page.getByRole('menuitem', { name: 'Can edit' }).click();
    await expect(page.getByRole('button', { name: 'Ben Roy: Can edit' })).toBeEnabled();
    await expect(ben.getByText('View only')).toBeHidden();
    await ben.context().setOffline(true);
    await noteText(ben).getByText('The old host').click();
    await ben.keyboard.press('End');
    await ben.keyboard.type(' Ask Sunita.');
    await expect(syncStatus(ben, 'Offline, saved on this device')).toBeVisible();
    await page.getByRole('button', { name: /^Ben Roy: / }).click();
    await page.getByRole('menuitem', { name: 'Can view' }).click();
    await expect(page.getByRole('button', { name: 'Ben Roy: Can view' })).toBeEnabled();
    await ben.context().setOffline(false);
    await expect(ben.getByRole('dialog', { name: /weren't added/ })).toBeVisible();
    await checkScreen(ben, 'refused-edits', true);
  });
});

test('teams, empty and full', async ({ page, browser }) => {
  test.slow();
  await signIn(page);
  await page.getByRole('button', { name: 'New team' }).filter({ visible: true }).click();
  await checkScreen(page, 'team-new', true);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await createTeam(page, 'Clinic team');
  await checkScreen(page, 'team-empty');

  await page.setViewportSize({ width: 1440, height: 900 });
  const link = await createLink(page, 'viewer');
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(link);
  await expect(visitor.getByText('Asha Rao invites you to a team')).toBeVisible();
  await expect(visitor.getByRole('button', { name: 'Continue as Asha Rao' })).toBeVisible();
  await checkScreen(visitor, 'invite-signed-out');
  await signIn(visitor, 'Ravi Nair');
  await visitor.goto(link);
  await expect(visitor.getByRole('button', { name: 'Accept' })).toBeVisible();
  await checkScreen(visitor, 'invite');
  const ben = await openTeamForSomeoneElse(browser, page, 'Ben Roy');
  const overview = page.url();
  await writeNote(page, 'Opening hours', 'Monday to Friday', 'Clinic team');
  await writeNote(page, 'Website move', '[] Copy the patient forms across', 'Clinic team');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Lower the DNS time');
  await page.getByRole('button', { name: 'Assigned to Asha Rao: Copy the patient' }).click();
  await checkScreen(page, 'assignee-menu', true);
  await page.getByRole('menuitem', { name: 'Ben Roy' }).click();
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await checkScreen(page, 'team-note');

  await page.goto(overview);
  await expect(page.getByRole('heading', { name: 'Ben Roy', level: 3 })).toBeVisible();
  await checkScreen(page, 'team');
  await page.getByRole('main').getByRole('button', { name: 'New task' }).click();
  await checkScreen(page, 'team-task-dialog', true);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Invite and change roles' }).click();
  await expect(page.getByRole('button', { name: 'Ben Roy: Can edit' })).toBeEnabled();
  await checkScreen(page, 'team-people', true);
  await page.keyboard.press('Escape');
  await page.goto('/tasks');
  await page.getByRole('tab', { name: 'Clinic team' }).click();
  await expect(page.getByText('Lower the DNS time')).toBeVisible();
  await checkScreen(page, 'team-tasks');
  await page.goto('/notes');
  await page.getByRole('radio', { name: 'Clinic team' }).click();
  await checkScreen(page, 'notes-of-a-team');

  await page.setViewportSize({ width: 1440, height: 900 });
  await writeNote(page, 'Budget');
  await chooseAction(page, 'Budget', 'Move somewhere else');
  await page.getByRole('radio', { name: 'Clinic team, top level' }).check();
  await expect(page.getByText('Ben Roy can open it after this.')).toBeVisible();
  await checkScreen(page, 'move-to-team', true);
  await expect(ben.getByRole('heading', { name: 'Clinic team', level: 1 })).toBeVisible();
});

test('the sync states', async ({ page }) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Trip to Hampi', 'Night train on the 16th');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await page.context().setOffline(true);
  await page.keyboard.type('\nBicycles from the station');
  await expect(noteText(page).locator('.unsent').filter({ hasText: 'Bicycles' })).toBeVisible();
  await checkScreen(page, 'offline');
  await syncStatus(page, 'Offline, saved on this device').click();
  await expect(page.getByRole('dialog', { name: 'Sync details' })).toBeVisible();
  await checkScreen(page, 'sync-details', true);
});

test('a phone can write a note and go back to the list', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Notes' }).click();
  await page
    .getByRole('region', { name: 'All notes' })
    .getByRole('button', { name: 'New note' })
    .click();
  await titleField(page).fill('Trip');
  await page.getByRole('link', { name: 'Back to all notes' }).click();
  await expect(page.getByRole('link', { name: /Trip/ })).toBeVisible();
});

test('reminders, empty and full', async ({ page, browserName }) => {
  test.slow();
  const canPush = browserName === 'chromium';
  if (canPush) await new PushDevice().install(page);
  await signIn(page);
  const open = () =>
    page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Reminders' })
      .filter({ visible: true })
      .click();
  await open();
  await expect(page.getByText('No devices get reminders yet.')).toBeVisible();
  await checkScreen(page, 'reminders-empty');

  await page.setViewportSize({ width: 1280, height: 900 });
  await writeNote(page, 'Trip', '[] Call the printer about the second proof');
  await page.keyboard.press('ControlOrMeta+.');
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await open();
  if (canPush) {
    await page.getByRole('main').getByRole('button', { name: 'Turn on notifications' }).click();
    await expect(page.getByText('This device', { exact: true })).toBeVisible();
  }
  await checkScreen(page, 'reminders');
});

test('new tasks and reminders', async ({ page }) => {
  test.slow();
  await signIn(page);
  await page.goto('/tasks');
  await page.getByRole('main').getByRole('button', { name: 'New task' }).click();
  await page
    .getByLabel('What needs doing?')
    .fill('Collect the parcel before the post office shuts');
  await checkScreen(page, 'task-dialog-empty', true);
  await page.getByRole('radio', { name: 'Tomorrow' }).click();
  await checkScreen(page, 'task-dialog', true);
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('main').getByRole('button', { name: 'New task' }).click();
  await page.getByLabel('What needs doing?').fill('Buy stamps');
  await page.keyboard.press('Enter');
  await page
    .getByRole('main')
    .getByRole('button', { name: /^Buy stamps/ })
    .click();
  await checkScreen(page, 'task-edit', true);
  await page.keyboard.press('Escape');
  await checkScreen(page, 'tasks-without-note');
  await page.goto('/reminders');
  await page.getByRole('main').getByRole('button', { name: 'New reminder' }).click();
  await checkScreen(page, 'reminder-dialog', true);
});

test('drawings, as a page and in a note', async ({ page, browser }) => {
  test.slow();
  await signIn(page);
  await page.getByRole('button', { name: 'New drawing in My notes' }).click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Website move');
  await page.keyboard.press('Enter');
  await checkScreen(page, 'drawing-empty');

  await page.setViewportSize({ width: 1440, height: 900 });
  await drawPlan(page);
  const ben = await openForSomeoneElse(browser, page, 'Ben Roy');
  await ben.mouse.move(900, 500);
  await page.keyboard.press('ControlOrMeta+a');
  await expect(page.getByRole('toolbar', { name: 'Selected' })).toBeVisible();
  await checkScreen(page, 'drawing');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: /^Colour and thickness/ }).click();
  await checkScreen(page, 'drawing-look', true);
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1440, height: 900 });
  await writeNote(page, 'What points where', 'Visitors go to the old host until Friday.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/drawing');
  await page.keyboard.press('Enter');
  await drawPlan(page);
  await checkScreen(page, 'note-drawing-open');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.keyboard.type('After that, to the new one.');
  await checkScreen(page, 'note-drawing');
});

test('images, on this device and still on their way', async ({ page, browser }) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Saturday market', 'What the stall looked like at nine.');
  await page.keyboard.press('Enter');
  const choosing = page.waitForEvent('filechooser');
  await page.keyboard.type('/image');
  await page.keyboard.press('Enter');
  const file = { name: 'market.png', mimeType: 'image/png', buffer: await drawMarket() };
  await (await choosing).setFiles(file);
  await expect(page.locator('.image img')).toBeVisible();
  await page.keyboard.type('Tomatoes sold out before ten.');
  await checkScreen(page, 'image');
  await page.getByRole('textbox', { name: 'Caption' }).fill('The new awning');
  await checkScreen(page, 'image-caption');
  await page.getByRole('button', { name: 'Add alt text' }).click();
  await page.getByLabel('What does the image show?').fill('A market stall under a striped awning');
  await checkScreen(page, 'image-alt-text', true);
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const other = await openSecondBrowser(browser, page, { serviceWorkers: 'block' });
  await other.route('**/images/**', (route) =>
    route.fulfill({ status: 404, json: { error: 'There is no such image.' } }),
  );
  await tree(other).getByRole('link', { name: 'Saturday market' }).click();
  await expect(other.getByText('Waiting for your other device')).toBeVisible();
  await checkScreen(other, 'image-waiting');
});

test('the blog, from the first post to its public page', async ({ page }) => {
  test.slow();
  await signIn(page);
  await page.goto('/blog');
  await expect(page.getByRole('button', { name: 'Write a post' })).toBeVisible();
  await checkScreen(page, 'blog-empty');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Write a post' }).click();
  await expect(titleField(page)).toBeFocused();
  await page.keyboard.type('Why we left the cloud');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await checkScreen(page, 'post-editor');
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.setViewportSize({ width: 1440, height: 900 });
  for (const title of ['Reading list', 'Bicycle repair', 'Website move']) {
    await writeNote(page, title, 'Not much here yet.');
  }
  await writeNote(page, 'Saturday market', 'What the stall looked like ');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type('at nine');
  await page.keyboard.press('ControlOrMeta+b');
  await page.keyboard.type(', before anyone came.\n');
  const insert = async (query: string, text = '') => {
    await page.keyboard.type(query);
    await page.keyboard.press('Enter');
    await page.keyboard.type(text);
  };
  const choosing = page.waitForEvent('filechooser');
  await insert('/image');
  const file = { name: 'market.png', mimeType: 'image/png', buffer: await drawMarket() };
  await (await choosing).setFiles(file);
  await expect(page.locator('.image img')).toBeVisible();
  await insert('## What sold\n/callout', 'Tomatoes were gone before ten.');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('[] Bring more crates');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await insert('/table', 'Fruit');
  for (const text of ['Crates', 'Left over', 'Tomatoes', '12', 'none']) {
    await page.keyboard.press('Tab');
    await page.keyboard.type(text);
  }
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('ArrowDown');
  await insert('/toggle', 'Prices');
  await page.keyboard.press('Enter');
  await page.keyboard.type('60 rupees a kilo');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await insert('/drawing');
  await drawPlan(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.keyboard.type('> Come early.\n\n```typescript ');
  await page.keyboard.type('const crates: number = 12;');
  await page.getByRole('button', { name: 'Look of this note' }).click();
  await chooseLook(page, 'Camera');
  await page.keyboard.press('Escape');
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  const publish = async (title: string, button: string) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await chooseAction(page, title, 'Publish to blog');
    await page.getByRole('dialog').getByRole('button', { name: button, exact: true }).click();
  };
  await publish('Reading list', 'Save as draft');
  await expect(page.getByRole('dialog')).toBeHidden();
  await publish('Bicycle repair', 'Publish');
  await page.getByRole('button', { name: 'Done' }).click();
  await chooseAction(page, 'Saturday market', 'Publish to blog');
  await expect(page.getByTitle('Preview of the post')).toBeVisible();
  await checkScreen(page, 'publish', true);
  await page.getByRole('dialog').getByRole('button', { name: 'Publish' }).click();
  const address = page.getByRole('textbox', { name: 'Address of the post' });
  await expect(address).toBeVisible();
  await checkScreen(page, 'published', true);
  const post = await address.inputValue();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.setViewportSize({ width: 1440, height: 900 });
  await titleField(page).click();
  await page.keyboard.type(', again');
  await expect(page.getByRole('button', { name: 'Published, with newer changes' })).toBeVisible();
  await checkScreen(page, 'note-published');
  await page.goto('/blog');
  await checkScreen(page, 'blog');
  await page.getByRole('main').getByRole('button', { name: 'Publish a note' }).click();
  await checkScreen(page, 'choose-note', true);
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Unpublish "Bicycle repair"' }).click();
  await checkScreen(page, 'unpublish', true);

  await page.goto(post);
  await checkScreen(page, 'post');
  await page.goto('/p/nothing-0000000000');
  await checkScreen(page, 'post-missing');
});

/** Two boxes, an arrow between them, and a loop around the second. */
async function drawPlan(page: Page): Promise<void> {
  const canvas = page.getByRole('application', { name: 'Canvas' });
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('There is no canvas.');
  const [left, top] = [box.x + 120, box.y + 70];
  const draw = async (key: string, ...points: [number, number][]) => {
    await page.keyboard.press(key);
    const [first = [0, 0], ...rest] = points;
    await page.mouse.move(left + first[0], top + first[1]);
    await page.mouse.down();
    for (const [x, y] of rest) await page.mouse.move(left + x, top + y, { steps: 4 });
    await page.mouse.up();
  };
  const label = async (text: string) => {
    await page.keyboard.press('Enter');
    await page.keyboard.type(text);
    await page.keyboard.press('Escape');
  };
  await draw('r', [0, 60], [130, 130]);
  await label('Visitors');
  await draw('r', [280, 60], [430, 130]);
  await label('New host');
  await page.getByRole('button', { name: /^Colour and thickness/ }).click();
  await page.getByRole('menuitem', { name: 'Green' }).click();
  await expect(canvas).toBeFocused();
  await draw('a', [140, 95], [270, 95]);
  const loop = Array.from({ length: 24 }, (_, step): [number, number] => {
    const angle = (step / 22) * 2 * Math.PI;
    return [355 + 115 * Math.cos(angle), 95 + 62 * Math.sin(angle)];
  });
  await draw('p', ...loop);
  await draw('t', [300, 185]);
  await page.keyboard.type('since Friday');
  await page.keyboard.press('Escape');
  await expect(canvas).toHaveAccessibleDescription(
    'Drawing with 2 rectangles, 1 arrow, 1 line and 1 text. It says: Visitors, New host, since Friday.',
  );
}
