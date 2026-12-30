import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { takePhoto } from './pictures';
import {
  isOnDevice,
  noteText,
  openSecondBrowser,
  signIn,
  syncStatus,
  titleField,
  tree,
  writeNote,
} from './steps';

const image = (page: Page) => noteText(page).locator('.image img');
const caption = (page: Page) => page.getByRole('textbox', { name: 'Caption' });
const isShown = (page: Page) =>
  expect
    .poll(() => image(page).evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

async function chooseImage(page: Page, name = 'market.jpg'): Promise<void> {
  const choosing = page.waitForEvent('filechooser');
  await page.keyboard.type('/image');
  await page.keyboard.press('Enter');
  const file = { name, mimeType: 'image/jpeg', buffer: await takePhoto() };
  await (await choosing).setFiles(file);
}

/** What a paste or a drop from outside the browser brings. */
async function pasteFile(page: Page, type: string, bytes: Buffer, html = ''): Promise<void> {
  const file = { type, html, bytes: bytes.toString('base64') };
  await noteText(page).evaluate((element, { type, html, bytes }) => {
    const data = new DataTransfer();
    const content = Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0));
    data.items.add(new File([content], `file.${type.split('/')[1]}`, { type }));
    if (html) data.setData('text/html', html);
    element.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
  }, file);
}

test('a photo added offline reaches the other browser, without where it was taken', async ({
  page,
  browser,
}) => {
  test.slow();
  await signIn(page);
  await writeNote(page, 'Market', 'Saturday');
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const other = await openSecondBrowser(browser, page);
  await tree(other).getByRole('link', { name: 'Market' }).click();
  await expect(noteText(other)).toContainText('Saturday');

  await isOnDevice(page);
  await page.context().setOffline(true);
  await page.keyboard.press('Enter');
  await chooseImage(page);
  await isShown(page);
  // Writing goes on below it.
  await page.keyboard.type('Tomatoes on the left');
  await expect(noteText(page).locator('p').last()).toHaveText('Tomatoes on the left');
  await page.reload();
  await isShown(page);
  await expect(syncStatus(page, 'Offline, saved on this device')).toBeVisible();
  await page.getByRole('button', { name: 'Offline, saved on this device' }).last().click();
  await expect(page.getByText('1 image to upload')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.context().setOffline(false);
  await expect(syncStatus(page, 'Synced')).toBeVisible();
  await isShown(other);
  await expect(noteText(other)).toContainText('Tomatoes on the left');

  // What the other person would get by saving the image.
  const bytes = await image(other).evaluate(async (img: HTMLImageElement) => [
    ...new Uint8Array(await (await fetch(img.src)).arrayBuffer()),
  ]);
  const metadata = await sharp(Buffer.from(bytes)).metadata();
  expect(metadata).toMatchObject({ format: 'webp', width: 1200, height: 800 });
  expect(metadata.exif).toBeUndefined();

  // The browser that got it has it without a connection too.
  await isOnDevice(other);
  await other.context().setOffline(true);
  await other.reload();
  await isShown(other);
});

test('size, caption and alt text, with the mouse and with the keyboard', async ({
  page,
  browser,
}) => {
  await signIn(page);
  await writeNote(page, 'Garden');
  await chooseImage(page);
  await isShown(page);
  const frame = page.locator('.image-frame');
  const full = (await frame.boundingBox())?.width ?? 0;
  const handle = page.getByRole('slider', { name: 'Image size' });
  const edge = await handle.boundingBox();
  if (!edge) throw new Error('There is no edge to drag.');
  const [x, y] = [edge.x + edge.width / 2, edge.y + edge.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - full / 2, y, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '50');
  await page.keyboard.press('ArrowRight');
  await expect(handle).toHaveAttribute('aria-valuenow', '55');

  await caption(page).fill('The first beans');
  await caption(page).press('Home');
  await page.keyboard.type('June. ');
  await expect(caption(page)).toHaveValue('June. The first beans');
  await caption(page).press('Enter');
  await page.keyboard.type('More next week.');

  await page.getByRole('button', { name: 'Add alt text' }).click();
  await page.getByLabel('What does the image show?').fill('Bean plants on canes');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('img', { name: 'Bean plants on canes' })).toBeVisible();

  await expect(syncStatus(page, 'Synced')).toBeVisible();
  const other = await openSecondBrowser(browser, page);
  await tree(other).getByRole('link', { name: 'Garden' }).click();
  await expect(other.getByRole('img', { name: 'Bean plants on canes' })).toBeVisible();
  await expect(caption(other)).toHaveValue('June. The first beans');
  const share = ((await other.locator('.image-frame').boundingBox())?.width ?? 0) / full;
  expect(share).toBeCloseTo(0.55, 1);
});

test('pasted files, and files that are not taken', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Clippings');
  await pasteFile(
    page,
    'image/png',
    await sharp(await takePhoto())
      .png()
      .toBuffer(),
  );
  await isShown(page);
  await pasteFile(page, 'image/gif', Buffer.from('GIF89a'));
  await expect(
    page.getByText('Images can be JPEG, PNG or WebP, and "file.gif" is not.'),
  ).toBeVisible();
  await pasteFile(page, 'image/png', Buffer.from('not an image'));
  await expect(page.getByText('"file.png" can\'t be read. The file may be damaged.')).toBeVisible();
  // Word sends a picture of the text along with the text.
  await pasteFile(page, 'image/png', await takePhoto(), '<p>Quarterly plan</p>');
  await expect(noteText(page)).toContainText('Quarterly plan');
  await expect(image(page)).toHaveCount(1);

  // Undo takes back together what happened within half a second.
  await page.waitForTimeout(600);
  await page.locator('.image-frame').click();
  await page.keyboard.press('Backspace');
  await expect(image(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await isShown(page);
});

test('an image copied into another note goes on working there', async ({ page, browser }) => {
  await signIn(page);
  await writeNote(page, 'From');
  await chooseImage(page);
  await isShown(page);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await writeNote(page, 'To');
  await page.keyboard.press('ControlOrMeta+v');
  await isShown(page);
  await expect(syncStatus(page, 'Synced')).toBeVisible();

  const other = await openSecondBrowser(browser, page);
  await tree(other).getByRole('link', { name: 'To' }).click();
  await expect(titleField(other)).toHaveText('To');
  await isShown(other);
});

test('a large photo is made smaller before it is uploaded', async ({ page }) => {
  await signIn(page);
  await writeNote(page, 'Harbour', 'Sunday');
  // Noise can't be compressed, so this has more than 4 MB.
  const noise = { type: 'gaussian', mean: 128, sigma: 60 } as const;
  const buffer = await sharp({
    create: { width: 3000, height: 2250, channels: 3, background: '#4a7c59', noise },
  })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 92 })
    .toBuffer();
  expect(buffer.length).toBeGreaterThan(4.5 * 1024 * 1024);
  expect(buffer.length).toBeLessThan(10 * 1024 * 1024);

  const uploading = page.waitForRequest(
    (request) => request.method() === 'PUT' && request.url().includes('/images/'),
  );
  await page.keyboard.press('Enter');
  const choosing = page.waitForEvent('filechooser');
  await page.keyboard.type('/image');
  await page.keyboard.press('Enter');
  await (await choosing).setFiles({ name: 'harbour.jpg', mimeType: 'image/jpeg', buffer });
  await isShown(page);
  const upload = await uploading;
  expect((await upload.response())?.ok()).toBe(true);
  expect(Number((await upload.allHeaders())['content-length'])).toBeLessThan(4 * 1024 * 1024);
  // It stands upright, as it was taken.
  const size = await image(page).evaluate(({ naturalWidth, naturalHeight }: HTMLImageElement) => ({
    naturalWidth,
    naturalHeight,
  }));
  expect(size.naturalHeight).toBeGreaterThan(size.naturalWidth);
});
