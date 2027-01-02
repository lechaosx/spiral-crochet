import { expect } from '@playwright/test';
import {
  allObjects,
  choosePoint,
  done,
  doWith,
  dragPoint,
  field,
  fillStorage,
  goOn,
  goTo,
  goToLastStep,
  largeObject,
  menuOf,
  nameField,
  openMenu,
  openShare,
  otherObjects,
  patternLines,
  placeBy,
  setStep,
  settled,
  startCrocheting,
  startWith,
  test,
  toDo,
  toStart,
  type,
} from './helpers.ts';

/** Rewrites what the browser has stored. */
async function changeStored(
  page: import('@playwright/test').Page,
  // biome-ignore lint/suspicious/noExplicitAny: what is stored may have any form
  change: (records: any[]) => unknown[],
): Promise<void> {
  const inStore = (records: unknown[] | null) =>
    page.evaluate(async (changed) => {
      const done = <T>(request: IDBRequest<T>) =>
        new Promise<T>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      const database = await done(indexedDB.open('spiral-crochet'));
      const store = () => database.transaction('projects', 'readwrite').objectStore('projects');
      for (const record of changed ?? []) await done(store().put(record));
      const stored = await done(store().getAll());
      database.close();
      return stored;
    }, records);
  await inStore(change(await inStore(null)));
}

test('work is there again after a reload', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  await type(page, 'Across', '14.3');
  await settled(page);
  const pattern = await patternLines(page);
  await page.reload();
  await settled(page);
  expect(await patternLines(page)).toBe(pattern);
  await choosePoint(page, 3);
  await expect(field(page, 'Across')).toHaveValue('14.3');
});

test('objects of an earlier version are not opened, and stay until they are deleted', async ({
  page,
}) => {
  // Anything that is served can make the store before the app opens it.
  await page.goto('/favicon.svg');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('spiral-crochet', 1);
        opening.onupgradeneeded = () => {
          const store = opening.result.createObjectStore('projects', { keyPath: 'id' });
          for (const [id, name] of [
            ['hat', 'Old hat'],
            ['vase', 'Old vase'],
          ]) {
            store.put({ id, deletedAt: null, editedAt: 1, design: { version: 2, name } });
            store.put({ id: `${id}/work`, work: { plans: [], made: 3, jump: null } });
          }
        };
        opening.onsuccess = () => {
          opening.result.close();
          resolve();
        };
        opening.onerror = () => reject(opening.error);
      }),
  );
  await startWith(page, 'Cone');
  await page.goto('/#/object/hat');
  await expect(page.getByRole('heading', { name: /earlier version of the app/ })).toBeVisible();
  await toStart(page);
  await expect(page.getByText('From an earlier version of the app')).toBeVisible();
  const outdated = (name: string) => page.locator('.bin').getByText(name);
  await expect(allObjects(page)).toHaveCount(1);
  await expect(page.getByRole('link', { name: /Old/ })).toHaveCount(0);
  await expect(outdated('Old hat').first()).toBeVisible();
  await page.getByRole('button', { name: 'Delete for good Old hat' }).click();
  await expect(outdated('Old hat')).toHaveCount(0);
  await page.reload();
  await expect(outdated('Old vase').first()).toBeVisible();
  await expect(outdated('Old hat')).toHaveCount(0);
  await expect(largeObject(page).getByRole('heading')).toHaveText('Cone');
});

test('a damaged object does not hide the others', async ({ page }) => {
  await startWith(page, 'Vase');
  await changeStored(page, ([vase]) => {
    const { generation, ...rest } = vase.design;
    const { design, ...bare } = vase;
    return [
      {
        ...{ ...vase, id: 'damaged', editedAt: vase.editedAt - 1 },
        design: { ...rest, name: 'Damaged vase' },
      },
      { ...bare, id: 'empty' },
    ];
  });
  await page.goto('/');
  await expect(allObjects(page)).toHaveCount(2);
  await page.getByRole('link', { name: /^Damaged vase/ }).click();
  await expect(page.getByRole('button', { name: 'Export the project' })).toBeVisible();
  await page.goto('/#/object/empty');
  await expect(page.getByRole('heading', { name: 'This object is not here' })).toBeVisible();
});

test('an exported project opens in a browser that has never seen it', async ({ page, browser }) => {
  await startWith(page, 'Mushroom hat');
  await dragPoint(page, 2, { x: 10, y: 0 });
  await nameField(page).fill('Čepice');
  await nameField(page).press('Enter');
  await page.getByRole('button', { name: 'Done' }).click();
  await placeBy(page, 'Even rounds');
  const pattern = await patternLines(page);
  const download = page.waitForEvent('download');
  const share = await openShare(page);
  await share.getByRole('button', { name: 'Save as file' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('cepice.crochet.json');

  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto('/');
  await other.getByLabel('Project file').setInputFiles(await file.path());
  await expect(nameField(other)).toHaveValue('Čepice');
  await settled(other);
  expect(await patternLines(other)).toBe(pattern);
  await other.reload();
  await expect(nameField(other)).toHaveValue('Čepice');
  await elsewhere.close();
});

test('a file that is no project is refused and changes nothing', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Project file').setInputFiles({
    name: 'photo.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"width": 3}'),
  });
  await expect(page.getByRole('alert')).toContainText('photo.json');
  await expect(allObjects(page)).toHaveCount(0);
});

test('projects can be renamed, duplicated, deleted and brought back', async ({ page }) => {
  await startWith(page, 'Ball');
  await toStart(page);
  await doWith(page, 'Ball', 'Rename');
  await page.getByLabel('New name').fill('Red ball');
  await page.getByLabel('New name').press('Enter');
  await doWith(page, 'Red ball', 'Duplicate');
  await expect(allObjects(page)).toHaveCount(2);
  await doWith(page, 'Red ball', 'Delete');
  await page.getByRole('button', { name: 'Bring it back Red ball' }).click();
  await expect(goOn(page)).toBeVisible();

  await doWith(page, 'Red ball copy', 'Delete');
  await page.reload();
  await expect(allObjects(page)).toHaveCount(1);
  await page.getByText('Deleted objects (1)').click();
  await page.getByRole('button', { name: 'Bring it back Red ball copy' }).click();
  await expect(allObjects(page)).toHaveCount(2);
  await expect(otherObjects(page).getByRole('link', { name: /^Red ball copy/ })).toBeFocused();

  await doWith(page, 'Red ball copy', 'Delete');
  await page.reload();
  await page.getByText('Deleted objects (1)').click();
  await page.getByRole('button', { name: 'Delete for good Red ball copy' }).click();
  await expect(page.getByText(/Deleted objects/)).toHaveCount(0);
  await page.reload();
  await expect(allObjects(page)).toHaveCount(1);
});

test('an object shows how far it is, and leads to where it goes on', async ({ page }) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await goToLastStep(page);
  await toStart(page);
  const ball = largeObject(page);
  await expect(ball).toContainText('1,005 of 1,009');
  await goOn(page).click();
  await done(page).click();
  await toStart(page);
  await expect(ball).toContainText('Finished');
  await goOn(page).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.locator('.lines').getByRole('option').nth(6).click();
  await page.getByRole('button', { name: 'I am here' }).click();
  await toStart(page);
  await expect(ball).toContainText(/\d of 1,009/);
  await expect(ball).not.toContainText('Finished');
  await page.reload();
  await expect(ball).toContainText(/\d of 1,009/);
});

test('the menu of an object goes by keys, and a second click in it meets nothing', async ({
  page,
}) => {
  for (const name of ['Ball', 'Vase', 'Cone']) await startWith(page, name);
  await page.goto('/');
  await expect(allObjects(page)).toHaveCount(3);
  await menuOf(page, 'Cone').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menuOf(page, 'Cone')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('New name')).toBeFocused();
  await page.keyboard.press('Escape');

  await openMenu(page, 'Cone');
  await page.getByRole('dialog').getByRole('button', { name: 'Rename' }).dblclick();
  await expect(page.getByLabel('New name')).toBeFocused();
  await page.keyboard.press('Escape');

  await openMenu(page, 'Cone');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).dblclick();
  await expect(page.getByRole('button', { name: 'Bring it back Cone' })).toBeVisible();
});

test('two windows on one project stay together', async ({ page, context }) => {
  await startWith(page, 'Cone');
  const other = await context.newPage();
  await other.goto(page.url());
  await settled(other);
  await choosePoint(page, 2);
  await type(page, 'Across', '15');
  await choosePoint(other, 2);
  await expect(field(other, 'Across')).toHaveValue('15');
});

test('the pattern can be copied and printed, with what one needs to work from it', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await startWith(page, 'Cone');
  await goTo(page, 'Crochet');
  await settled(page);
  const share = page.getByRole('button', { name: 'Share' });
  const copy = page.getByRole('button', { name: 'Copy as text' });
  const copied = () => page.evaluate(() => navigator.clipboard.readText());
  await share.click();
  await expect(page.getByRole('dialog').getByRole('button')).toHaveCount(3);
  await copy.click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await copied()).toMatch(/^Cone\n.* high, .* wide\nhalf double crochet/);
  expect(await copied()).not.toContain('Round 1');

  await setStep(page, 'One round');
  await share.click();
  // It is another pattern, which has not been copied.
  await copy.click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  const text = await copied();
  expect(text).toContain('\nRound 1: ');

  await page.evaluate(() => {
    window.print = () => window.dispatchEvent(new Event('beforeprint'));
  });
  await page.getByRole('button', { name: 'Print or PDF' }).click();
  await expect(page.locator('.print-sheet')).toHaveText(text);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.editor')).toBeHidden();
});

test('the pattern is handed to other apps where the device can do that', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.share = async (what) => {
      document.title = JSON.stringify(what);
    };
  });
  await startWith(page, 'Cone');
  await startCrocheting(page);
  const share = await openShare(page);
  await expect(share.getByRole('button', { name: 'Copy as text' })).toHaveCount(0);
  await share.getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => page.title()).toMatch(/\d HDC, INC/);
  expect(JSON.parse(await page.title()).title).toBe('Cone');
});

test('what was typed without Enter is kept when going back', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  const size = field(page, 'Across');
  await size.fill('14.3');
  await page.goBack();
  await toStart(page);
  await goOn(page).click();
  await choosePoint(page, 3);
  await expect(size).toHaveValue('14.3');
});

test('work that could not be saved stays until the page is closed, which is asked first', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await fillStorage(page);
  await choosePoint(page, 3);
  await type(page, 'Across', '14.3');
  await expect(page.getByText('Not saved in this browser. Save it as a file')).toBeVisible();
  await toStart(page);
  await expect(allObjects(page)).toContainText('Not saved in this browser');
  await goOn(page).click();
  await expect(page.getByText('Not saved in this browser. Save it as a file')).toBeVisible();
  await choosePoint(page, 3);
  await expect(field(page, 'Across')).toHaveValue('14.3');

  const asked = page.waitForEvent('dialog');
  const closed = page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await closed;
});

test('with full storage a new object opens and says that it is not saved', async ({ page }) => {
  await startWith(page, 'Vase');
  await toStart(page);
  await fillStorage(page);
  await page.getByRole('link', { name: 'New object' }).click();
  await page.getByRole('button', { name: /^Cone/ }).click();
  await expect(page.getByRole('heading', { name: 'Cone', level: 1 })).toBeAttached();
  await expect(page.getByText('Not saved in this browser. Save it as a file')).toBeVisible();
  await toStart(page);
  await expect(largeObject(page)).toContainText('Cone');
  await expect(allObjects(page)).toHaveCount(2);
});

test('what full storage does to a change is said, and a deleted object stays one', async ({
  page,
}) => {
  for (const name of ['Cone', 'Vase']) await startWith(page, name);
  await toStart(page);
  await fillStorage(page);
  await doWith(page, 'Cone', 'Delete');
  await expect(page.getByRole('alert')).toHaveText(
    'The browser could not save that: its storage is full. It is undone once this page is closed.',
  );
  await expect(otherObjects(page)).toContainText('Deleted');
  await expect(otherObjects(page)).not.toContainText('Not saved');
  await page.getByRole('link', { name: 'New object' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('objects can be made and copying is explained over plain HTTP', async ({ page }) => {
  // Browsers leave these out there. The address of the test server counts as safe.
  await page.addInitScript(() => {
    Reflect.deleteProperty(Crypto.prototype, 'randomUUID');
    Reflect.deleteProperty(Navigator.prototype, 'clipboard');
  });
  await startWith(page, 'Cone');
  await goTo(page, 'Crochet');
  await settled(page);
  await page.getByRole('button', { name: 'Share' }).click();
  await page.getByRole('button', { name: 'Copy as text' }).click();
  await expect(page.getByRole('alert')).toContainText('Copy it from here');
  const byHand = page.getByRole('dialog').getByRole('textbox');
  await expect(byHand).toBeFocused();
  const selected = await byHand.evaluate((area: HTMLTextAreaElement) =>
    area.value.slice(area.selectionStart, area.selectionEnd),
  );
  expect(selected).toMatch(/^Cone\n[\s\S]*\d HDC, INC/);
});

test('an object deleted in another window can be brought back', async ({ page, context }) => {
  await startWith(page, 'Cone');
  const other = await context.newPage();
  await other.goto('/');
  await doWith(other, 'Cone', 'Delete');
  await expect(page.getByText('Deleted in another window')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await other.getByRole('button', { name: 'Bring it back' }).click();
  await settled(page);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  await doWith(other, 'Cone', 'Delete');
  await other.reload();
  await other.getByText('Deleted objects (1)').click();
  await other.getByRole('button', { name: 'Delete for good Cone' }).click();
  await expect(allObjects(other)).toHaveCount(0);
  await expect(page.getByText('Deleted in another window')).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await settled(page);
  await expect(allObjects(other)).toHaveCount(1);
});

test('an object that cannot be drawn leaves a way back and can be exported', async ({ page }) => {
  await startWith(page, 'Cone');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('spiral-crochet');
        opening.onsuccess = () => {
          const change = opening.result.transaction('projects', 'readwrite');
          const store = change.objectStore('projects');
          const reading = store.getAll();
          reading.onsuccess = () => {
            const [project] = reading.result;
            project.design.shape.segments = null;
            store.put(project);
          };
          change.oncomplete = () => resolve();
          change.onerror = () => reject(change.error);
        };
      }),
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Cone cannot be shown' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export the project' }).click();
  expect((await download).suggestedFilename()).toBe('cone.crochet.json');
  await toStart(page);
  await expect(allObjects(page)).toHaveCount(1);
});

test('a window lets go of the objects once a newer version of the app stores them', async ({
  page,
  context,
}) => {
  await startWith(page, 'Ball');
  const newer = await context.newPage();
  await newer.goto('/favicon.svg');
  const upgrade = () =>
    newer.evaluate(
      () =>
        new Promise<string>((resolve) => {
          const request = indexedDB.open('spiral-crochet', 1000);
          request.onsuccess = () => resolve('open');
          request.onblocked = () => resolve('blocked');
        }),
    );
  expect(await upgrade()).toBe('open');
  await expect(page.getByRole('heading', { name: 'A newer version' })).toBeVisible();
});

/** Presses a button every 30 ms. */
const tapQuickly = (button: import('@playwright/test').Locator, times: number) =>
  button.evaluate(async (one: HTMLElement, taps) => {
    for (let i = 0; i < taps; i++) {
      one.click();
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
  }, times);

test('two windows with the same piece do not lose a step', async ({ page, context }) => {
  await startWith(page, 'Vase');
  await startCrocheting(page);
  const first = await toDo(page);
  const other = await context.newPage();
  await other.goto(page.url());
  await expect(done(other)).toBeVisible();
  const steps = 40;
  await tapQuickly(done(page), steps);
  await settled(page);
  const place = await toDo(page);
  await expect.poll(() => toDo(other)).toBe(place);
  const back = page.getByRole('button', { name: 'Back', exact: true });
  await tapQuickly(back, steps);
  await expect.poll(() => toDo(page)).toBe(first);
  await expect.poll(() => toDo(other)).toBe(first);
});

test('a step that the browser gives up storing is said to be unsaved', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (error) => errors.push(error));
  await startWith(page, 'Ball');
  await startCrocheting(page);
  await settled(page);
  await page.evaluate(() => {
    IDBTransaction.prototype.commit = function () {
      this.abort();
    };
  });
  await done(page).click();
  await expect(page.getByText('Not saved in this browser. Save it as a file')).toBeVisible();
  expect(errors).toEqual([]);
});
