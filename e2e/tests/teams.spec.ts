import { expect, test, type Page } from '@playwright/test';
import {
  chooseAction,
  createTeam,
  notesOf,
  noteText,
  openTeamForSomeoneElse,
  sharedNotes,
  signIn,
  syncStatus,
  tree,
  writeNote,
} from './steps';

const TEAM = 'Clinic team';

/** Everything that this browser has stored for its notes, as text. */
function readStorage(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const found: unknown[] = [];
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      const database = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(new Error('The database did not open.'));
      });
      for (const store of database.objectStoreNames) {
        found.push(
          await new Promise((resolve) => {
            const request = database.transaction(store).objectStore(store).getAll();
            request.onsuccess = () => resolve(request.result);
          }),
        );
      }
      database.close();
    }
    const asText = (_: string, value: unknown) =>
      value instanceof Uint8Array ? new TextDecoder().decode(value) : value;
    return JSON.stringify(found, asText);
  });
}

async function changeRole(page: Page, name: string, role: string): Promise<void> {
  await page.getByRole('button', { name: 'Invite and change roles' }).click();
  await page.getByRole('button', { name: new RegExp(`^${name}: `) }).click();
  await page.getByRole('menuitem', { name: role }).click();
}

test('a member gets the notes and a task with a reminder, and loses all when removed', async ({
  page,
  browser,
}) => {
  // Two browsers. In CI's WebKit a click can take over a second.
  test.slow();
  await signIn(page);
  await createTeam(page, TEAM);
  await expect(page.getByText('No notes yet. Everyone in the team')).toBeVisible();
  const overview = page.url();
  // With the dialog, as a person would.
  await page.getByRole('button', { name: 'Invite and change roles' }).click();
  await expect(page.getByText('Only you are here.')).toBeVisible();
  await page.getByRole('radio', { name: 'Can edit' }).click();
  await page.getByRole('button', { name: 'Create link' }).click();
  const address = await page.getByLabel('Address of the new link').inputValue();
  await page.getByRole('button', { name: 'Done' }).click();
  const ben = await (await browser.newContext()).newPage();
  await signIn(ben, 'Ben Roy');
  await ben.goto(address);
  await expect(ben.getByText('Asha Rao invites you to a team')).toBeVisible();
  await ben.getByRole('button', { name: 'Accept' }).click();
  await expect(ben.getByRole('heading', { name: TEAM, level: 1 })).toBeVisible();

  await writeNote(page, 'Website move', '[] Copy the patient forms', TEAM);
  await page.getByRole('button', { name: 'Assigned to Asha Rao: Copy the patient forms' }).click();
  await page.getByRole('menuitem', { name: 'Ben Roy' }).click();
  await page.getByRole('button', { name: 'Add a due date: Copy the patient forms' }).click();
  await page.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  const main = ben.getByRole('navigation', { name: 'Main' }).filter({ visible: true });
  await main.getByRole('link', { name: 'Tasks' }).click();
  await expect(ben.getByRole('checkbox', { name: 'Copy the patient forms' })).toBeVisible();
  await main.getByRole('link', { name: 'Reminders' }).click();
  await expect(ben.getByText('Copy the patient forms')).toBeVisible();
  await notesOf(ben, TEAM).getByRole('link', { name: 'Website move' }).click();
  await expect(noteText(ben)).toContainText('Copy the patient forms');
  expect(await readStorage(ben)).toContain('Copy the patient forms');

  await page.goto(overview);
  await changeRole(page, 'Ben Roy', 'Remove');
  await expect(ben.getByRole('heading', { name: "This note isn't here" })).toBeVisible();
  await expect(notesOf(ben, TEAM)).toBeHidden();
  await expect(sharedNotes(ben)).toBeHidden();
  await expect.poll(() => readStorage(ben)).not.toContain('Copy the patient forms');
  expect(await readStorage(ben)).not.toContain('Website move');
  await ben.goto(overview);
  await expect(ben.getByRole('heading', { name: "This team isn't here" })).toBeVisible();

  // The task stays, and says that nobody here has it.
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'No longer in the team' })).toBeVisible();
});

test('a viewer of a team sees its tasks and notes without any way to change them', async ({
  page,
  browser,
}) => {
  // Two browsers. In CI's WebKit a click can take over a second.
  test.slow();
  await signIn(page);
  await createTeam(page, TEAM);
  const ben = await openTeamForSomeoneElse(browser, page, 'Ben Roy', 'viewer');
  await expect(ben.getByRole('main').getByRole('button', { name: 'New note' })).toBeHidden();
  await expect(notesOf(ben, TEAM).getByRole('button', { name: /^New/ })).toBeHidden();

  // A task of the team that is in no note.
  await page.getByRole('main').getByRole('button', { name: 'New task' }).click();
  await page.getByLabel('What needs doing?').fill('Order new signs');
  await expect(page.getByLabel('List')).toHaveValue(/.+/);
  // Viewers can't tick a task, so they can't get one.
  await expect(page.getByLabel('Assigned to').getByRole('option')).toHaveText([
    'Asha Rao (you)',
    'Nobody',
  ]);
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(ben.getByRole('checkbox', { name: 'Order new signs' })).toBeDisabled();
  await expect(ben.getByRole('heading', { name: 'Asha Rao', level: 3 })).toBeVisible();

  await changeRole(page, 'Ben Roy', 'Can edit');
  await expect(ben.getByRole('checkbox', { name: 'Order new signs' })).toBeEnabled();
  await ben.getByRole('button', { name: 'Assigned to Asha Rao: Order new signs' }).click();
  await ben.getByRole('menuitem', { name: 'Ben Roy (you)' }).click();
  await expect(ben.getByRole('heading', { name: 'Ben Roy (you)', level: 3 })).toBeVisible();
  await ben.goto('/tasks');
  await expect(ben.getByRole('checkbox', { name: 'Order new signs' })).toBeVisible();
});

test('a note moves to a team and back', async ({ page, browser }) => {
  // Two browsers. In CI's WebKit a click can take over a second.
  test.slow();
  await signIn(page);
  await createTeam(page, TEAM);
  const ben = await openTeamForSomeoneElse(browser, page, 'Ben Roy');
  await writeNote(page, 'Opening hours', 'Monday to Friday');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await expect(notesOf(ben, TEAM).getByRole('link', { name: 'Opening hours' })).toBeHidden();

  await chooseAction(page, 'Opening hours', 'Move somewhere else');
  await page.getByRole('radio', { name: `${TEAM}, top level` }).check();
  await expect(page.getByText('Ben Roy can open it after this.')).toBeVisible();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(notesOf(page, TEAM).getByRole('link', { name: 'Opening hours' })).toBeVisible();
  await expect(tree(page).getByRole('link', { name: 'Opening hours' })).toBeHidden();
  await notesOf(ben, TEAM).getByRole('link', { name: 'Opening hours' }).click();
  await expect(noteText(ben)).toContainText('Monday to Friday');
  // The open note goes on without a break.
  await noteText(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(', nine to five');
  await expect(noteText(ben)).toContainText('nine to five');

  await page.getByRole('main').getByRole('button', { name: 'Actions for Opening hours' }).click();
  await page.getByRole('menuitem', { name: 'Move somewhere else' }).click();
  await page.getByRole('radio', { name: 'My notes, top level' }).check();
  await expect(page.getByText("Ben Roy can't open it any more.")).toBeVisible();
  await page.context().setOffline(true);
  await expect(page.getByText('Moving it somewhere else needs a connection')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move', exact: true })).toBeDisabled();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(tree(page).getByRole('link', { name: 'Opening hours' })).toBeVisible();
  await expect(ben.getByRole('heading', { name: "This note isn't here" })).toBeVisible();
});

test('leaving, renaming and deleting a team', async ({ page, browser }) => {
  await signIn(page);
  await createTeam(page, TEAM);
  const ben = await openTeamForSomeoneElse(browser, page, 'Ben Roy');
  const act = async (who: Page, team: string, action: string) => {
    await who
      .getByRole('main')
      .getByRole('button', { name: `Actions for ${team}` })
      .click();
    await who.getByRole('menuitem', { name: action }).click();
  };
  await act(page, TEAM, 'Leave team');
  await expect(page.getByRole('dialog', { name: 'A team needs an owner' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await act(page, TEAM, 'Rename');
  await page.getByRole('textbox', { name: 'Name' }).fill('Front desk');
  await page.keyboard.press('Enter');
  await expect(ben.getByRole('heading', { name: 'Front desk', level: 1 })).toBeVisible();

  await act(ben, 'Front desk', 'Leave team');
  await ben.getByRole('button', { name: 'Leave team' }).click();
  await expect(ben.getByRole('heading', { name: "This team isn't here" })).toBeVisible();
  await expect(page.getByRole('main').getByText('Ben Roy')).toBeHidden();

  await act(page, 'Front desk', 'Delete team');
  const confirm = page.getByRole('button', { name: 'Delete team' });
  await page.getByRole('textbox', { name: 'Type "Front desk"' }).fill('Front');
  await expect(confirm).toBeDisabled();
  await page.getByRole('textbox', { name: 'Type "Front desk"' }).fill('Front desk');
  await confirm.click();
  await expect(notesOf(page, 'Front desk')).toBeHidden();
});
