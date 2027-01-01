import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  choosePoint,
  done,
  doWith,
  dragPoint,
  field,
  fillStorage,
  goOnAt,
  goTo,
  menuOf,
  openMenu,
  patternLines,
  placeBy,
  settled,
  show,
  startCrocheting,
  startWith,
  test,
  toDo,
  type,
} from './helpers.ts';

/** Rewrites what the browser has stored, which another version of the app may have saved. */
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

const objects = (page: import('@playwright/test').Page) =>
  page.getByRole('region', { name: 'Your objects' }).getByRole('listitem');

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

test('an object saved by the first version opens with the same pattern', async ({ page }) => {
  await startWith(page, 'Cone');
  const pattern = await patternLines(page);
  await changeStored(page, ([{ material, setGauges, design, ...cone }]) => {
    const { tip, segments, ...shape } = design.shape;
    const node = ({ join, ...rest }: Record<string, unknown>) => ({
      ...rest,
      tangent: { kind: 'corner', in: null, out: null },
    });
    const [{ placement, to }] = segments;
    const before = {
      ...design,
      version: 1,
      shape: { ...shape, tip: node(tip), segments: [{ placement, to: node(to) }] },
      generation: { ...design.generation, stitch: 'hdc' },
    };
    return [{ ...cone, design: before }];
  });
  await page.reload();
  await settled(page);
  // Parts had no names then.
  expect(await patternLines(page)).toBe(pattern?.replace('Side', 'Part 1'));
  await page.locator('.yarn').click();
  await expect(page.getByLabel('Short name in the pattern')).toHaveValue('HDC');
});

test('a damaged object does not hide the others', async ({ page }) => {
  await startWith(page, 'Vase');
  await changeStored(page, ([vase]) => {
    const { generation, ...rest } = vase.design;
    const { design, ...bare } = vase;
    return [
      { ...vase, id: 'damaged', design: { ...rest, name: 'Damaged vase' } },
      { ...bare, id: 'empty' },
    ];
  });
  await page.goto('/');
  await expect(objects(page)).toHaveCount(2);
  await page.getByRole('link', { name: /^Damaged vase/ }).click();
  await expect(page.getByRole('button', { name: 'Export the project' })).toBeVisible();
  await page.goto('/#/object/empty');
  await expect(page.getByRole('heading', { name: 'This object is not here' })).toBeVisible();
});

test('an exported project opens in a browser that has never seen it', async ({ page, browser }) => {
  await startWith(page, 'Mushroom hat');
  await dragPoint(page, 2, { x: 10, y: 0 });
  await page.getByLabel('Name of the object').fill('Čepice');
  await page.getByLabel('Name of the object').press('Enter');
  await page.getByRole('button', { name: 'Done' }).click();
  await page.locator('.row.whole').click();
  await placeBy(page, 'Even rounds');
  const pattern = await patternLines(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('cepice.crochet.json');

  const elsewhere = await browser.newContext();
  const other = await elsewhere.newPage();
  await other.goto('/');
  await other.getByLabel('Project file').setInputFiles(await file.path());
  await expect(other.getByLabel('Name of the object')).toHaveValue('Čepice');
  await settled(other);
  expect(await patternLines(other)).toBe(pattern);
  await other.reload();
  await expect(other.getByLabel('Name of the object')).toHaveValue('Čepice');
  await elsewhere.close();
});

test('a file that is no project is refused and changes nothing', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Project file').setInputFiles({
    name: 'photo.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"width": 3}'),
  });
  await expect(page.getByRole('alert')).toContainText('photo.json could not be opened');
  await expect(objects(page)).toHaveCount(0);
});

test('projects can be renamed, duplicated, deleted and brought back', async ({ page }) => {
  await startWith(page, 'Ball');
  await page.getByRole('link', { name: 'All objects' }).click();
  await doWith(page, 'Ball', 'Rename');
  await page.getByLabel('New name').fill('Red ball');
  await page.getByLabel('New name').press('Enter');
  await doWith(page, 'Red ball', 'Duplicate');
  await expect(objects(page)).toHaveCount(2);
  await doWith(page, 'Red ball', 'Delete');
  await expect(objects(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(objects(page)).toHaveCount(2);

  await doWith(page, 'Red ball copy', 'Delete');
  await expect(objects(page)).toHaveCount(1);
  await page.reload();
  await page.getByText('Deleted objects (1)').click();
  await page.getByRole('button', { name: 'Bring back Red ball copy' }).click();
  await expect(objects(page)).toHaveCount(2);

  await doWith(page, 'Red ball copy', 'Delete');
  await page.getByText('Deleted objects (1)').click();
  await page.getByRole('button', { name: 'Delete for good Red ball copy' }).click();
  await expect(page.getByText(/Deleted objects/)).toHaveCount(0);
  await page.reload();
  await expect(objects(page)).toHaveCount(1);
});

test('an object shows how far it is, and leads to where it goes on', async ({ page }) => {
  await startWith(page, 'Ball');
  await page.getByRole('link', { name: 'All objects' }).click();
  const ball = page.getByRole('link', { name: /^Ball/ });
  await expect(ball).toContainText('Not begun yet');
  await ball.click();
  await startCrocheting(page);
  await goOnAt(page, 'pull closed');
  await expect(page.locator('.progress')).toContainText(/^([\d,]+) of \1/);
  await page.getByRole('link', { name: 'All objects' }).click();
  await expect(ball).toContainText('Crocheting, 100 %');
  await ball.click();
  await done(page).click();
  await page.getByRole('link', { name: 'All objects' }).click();
  await expect(ball).toContainText('Finished');
  await ball.click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.locator('.lines').getByRole('option').nth(6).click();
  await page.getByRole('button', { name: 'I am here' }).click();
  await page.getByRole('link', { name: 'All objects' }).click();
  await expect(ball).toContainText(/Crocheting, [1-9]\d? %/);
  await page.reload();
  await expect(ball).toContainText(/Crocheting, [1-9]\d? %/);
});

test('the menu of an object goes by keys, and a second click in it meets nothing', async ({
  page,
}) => {
  for (const name of ['Ball', 'Vase', 'Cone']) await startWith(page, name);
  await page.goto('/');
  await expect(objects(page)).toHaveCount(3);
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
  await expect(objects(page)).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Bring it back' })).toBeVisible();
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

test('the pattern can be copied, saved as text and printed', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await startWith(page, 'Cone');
  await goTo(page, 'Crochet');
  await settled(page);
  const share = page.getByRole('button', { name: 'Share' });
  await share.click();
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible();
  await page.keyboard.press('Escape');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Magic ring:');
  expect(copied).not.toContain('Round 1');

  await show(page, 'Split the pattern by round');
  await share.click();
  // It is another pattern, which has not been copied.
  await expect(page.getByRole('button', { name: 'Copy' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save as text' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('cone-pattern.txt');
  const saved = await readFile(await file.path(), 'utf8');
  expect(saved).toContain('\nRound 1: ');

  await page.evaluate(() => {
    window.print = () => window.dispatchEvent(new Event('beforeprint'));
  });
  await share.click();
  await page.getByRole('button', { name: 'Print' }).click();
  await expect(page.locator('.print-sheet')).toHaveText(saved);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.editor')).toBeHidden();
});

test('what was typed without Enter is kept when going back', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePoint(page, 3);
  const size = field(page, 'Across');
  await size.fill('14.3');
  await page.goBack();
  await page.getByRole('link', { name: /^Vase/ }).click();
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
  await expect(page.getByText('Not saved in this browser. Export')).toBeVisible();
  await page.getByRole('link', { name: 'All objects' }).click();
  await expect(objects(page)).toContainText('Not saved in this browser');
  await page.getByRole('link', { name: /^Vase/ }).click();
  await expect(page.getByText('Not saved in this browser. Export')).toBeVisible();
  await choosePoint(page, 3);
  await expect(field(page, 'Across')).toHaveValue('14.3');

  const asked = page.waitForEvent('dialog');
  const closed = page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await closed;
});

test('a new object says why it was not saved', async ({ page }) => {
  await page.goto('/');
  await fillStorage(page);
  await page.getByRole('button', { name: /^Cone/ }).click();
  await expect(page.getByRole('alert')).toContainText('its storage is full');
  await expect(objects(page)).toHaveCount(1);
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
  await page.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByRole('alert')).toContainText('Choose “Save as text” instead');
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
  await other.getByText('Deleted objects (1)').click();
  await other.getByRole('button', { name: 'Delete for good Cone' }).click();
  await expect(objects(other)).toHaveCount(0);
  await expect(page.getByText('Deleted in another window')).toBeVisible();
  await page.getByRole('button', { name: 'Bring it back' }).click();
  await settled(page);
  await expect(objects(other)).toHaveCount(1);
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
  await page.getByRole('link', { name: 'All objects' }).click();
  await expect(objects(page)).toHaveCount(1);
});

test('a window with an older version of the app cannot take away what is crocheted', async ({
  page,
}) => {
  await startWith(page, 'Ball');
  await startCrocheting(page);
  for (let i = 0; i < 5; i++) await done(page).click();
  await settled(page);
  const place = await toDo(page);
  // It stores what it knows of an object.
  await changeStored(page, (records) =>
    records
      .filter(({ design }) => design)
      .map(({ id, design, startsAt, material, setGauges, deletedAt }) => ({
        ...{ id, startsAt, material, setGauges, deletedAt, editedAt: Date.now() },
        design: { ...design, name: 'Red ball' },
      })),
  );
  await page.reload();
  await expect(done(page)).toBeVisible();
  await expect(page.getByLabel('Name of the object')).toHaveValue('Red ball');
  expect(await toDo(page)).toBe(place);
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
  await expect(back).toBeDisabled();
  await expect(other.getByRole('button', { name: 'Back', exact: true })).toBeDisabled();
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
  await expect(page.getByText('Not saved in this browser. Export')).toBeVisible();
  expect(errors).toEqual([]);
});
