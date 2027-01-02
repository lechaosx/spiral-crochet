import { expect, type Locator, type Page } from '@playwright/test';
import {
  choosePart,
  done,
  doWith,
  goOn,
  goToLastStep,
  largeObject,
  menuOf,
  otherObjects,
  picturesDrawn,
  settled,
  startCrocheting,
  startWith,
  startWithWalledHat,
  test,
  toStart,
  type,
} from './helpers.ts';

const title = (page: Page) => largeObject(page).getByRole('heading');
/** What the other objects are called, from the top. */
const names = (page: Page) => otherObjects(page).locator('strong').allTextContents();

const shape = (page: Page, name: string) =>
  page.getByRole('button', { name: new RegExp(`^${name}`) });

test('with nothing made yet there are shapes to begin with, and nothing to go back to', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Spiral Crochet');
  const ways = page.getByRole('main').getByRole('listitem');
  await expect(ways).toHaveText([
    /^Draw your own/,
    /^Mushroom hat46.1 × 25.1 cm/,
    ...Array(5).fill(/cm$/),
  ]);
  await expect(page.getByRole('link', { name: 'All objects' })).toHaveCount(0);
  await shape(page, 'Ball').click();
  await settled(page);
  await toStart(page);
  await expect(title(page)).toHaveText('Ball');
  await page.getByRole('link', { name: 'New object' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('New object');
  await expect(shape(page, 'Cone')).toBeVisible();
  await page.getByRole('link', { name: 'All objects' }).click();
  await expect(title(page)).toHaveText('Ball');
});

test('the object that was worked on last is there to go on with, and the others follow', async ({
  page,
}) => {
  for (const name of ['Ball', 'Vase', 'Cone']) await startWith(page, name);
  await toStart(page);
  await expect(title(page)).toHaveText('Cone');
  expect(await names(page)).toEqual(['Vase', 'Ball']);
  await expect(otherObjects(page).first()).toContainText('Not begun');
  await expect(goOn(page)).toHaveText('Go on designing');

  // To look at one is not to work on it, nor is giving it a name or copying it.
  await otherObjects(page).getByRole('link', { name: /^Ball/ }).click();
  await settled(page);
  await toStart(page);
  await doWith(page, 'Ball', 'Rename');
  await page.getByLabel('New name').fill('Red ball');
  await page.getByLabel('New name').press('Enter');
  await expect(otherObjects(page).getByRole('link', { name: /^Red ball/ })).toBeFocused();
  await doWith(page, 'Cone', 'Duplicate');
  await expect.poll(() => names(page)).toEqual(['Cone copy', 'Vase', 'Red ball']);
  await page.reload();
  await expect(title(page)).toHaveText('Cone');
  expect(await names(page)).toEqual(['Cone copy', 'Vase', 'Red ball']);

  await otherObjects(page)
    .getByRole('link', { name: /^Red ball/ })
    .click();
  await startCrocheting(page);
  for (let i = 0; i < 3; i++) await done(page).click();
  const progress = await page.locator('.progress').innerText();
  await toStart(page);
  await expect(title(page)).toHaveText('Red ball');
  await expect(largeObject(page).locator('.progress')).toHaveText(progress, { useInnerText: true });
  await goOn(page, 'Go on crocheting').click();
  await expect(done(page)).toBeVisible();
  await goToLastStep(page);
  await done(page).click();
  await toStart(page);
  await expect(largeObject(page)).toContainText('Finished');
  await expect(goOn(page)).toHaveText('Open');
});

test('a press on the large object does what its button does', async ({ page }) => {
  await startWith(page, 'Ball');
  await toStart(page);
  await picturesDrawn(page);
  const { x, y, width, height } = (await page.getByRole('main').boundingBox())!;
  await page.mouse.click(x + width / 2, y + height / 2);
  await expect(page.getByRole('button', { name: 'Design' })).toBeVisible();
});

test('a deleted object keeps its place until it is brought back or the page is left', async ({
  page,
}) => {
  for (const name of ['Ball', 'Vase', 'Cone']) await startWith(page, name);
  await toStart(page);
  const back = (name: string) => page.getByRole('button', { name: `Bring it back ${name}` });
  const places = () =>
    page
      .locator('h2, .objects li')
      .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  const before = await places();
  await doWith(page, 'Vase', 'Delete');
  await expect(back('Vase')).toBeFocused();
  await expect(otherObjects(page).getByRole('link')).toHaveCount(1);
  expect(await places()).toEqual(before);
  await page.keyboard.press('Enter');
  await expect(otherObjects(page).getByRole('link', { name: /^Vase/ })).toBeFocused();

  await doWith(page, 'Cone', 'Delete');
  await expect(goOn(page)).toHaveCount(0);
  expect(await places()).toEqual(before);
  await back('Cone').click();
  await expect(goOn(page)).toBeVisible();

  await doWith(page, 'Cone', 'Delete');
  await expect(back('Cone')).toBeVisible();
  await page.reload();
  await expect(title(page)).toHaveText('Vase');
  for (const name of ['Vase', 'Ball']) await doWith(page, name, 'Delete');
  await expect(back('Ball')).toBeVisible();

  await page.reload();
  await expect(shape(page, 'Ball')).toBeVisible();
  await page.getByText('Deleted objects (3)').click();
  await back('Ball').click();
  await expect(title(page)).toHaveText('Ball');
});

test('what another window does moves nothing', async ({ page, context }) => {
  for (const name of ['Ball', 'Vase']) await startWith(page, name);
  await toStart(page);
  await expect(title(page)).toHaveText('Vase');
  const other = await context.newPage();
  await startWith(other, 'Cone');
  await expect.poll(() => names(page)).toEqual(['Cone', 'Ball']);
  await toStart(other);
  await otherObjects(other).getByRole('link', { name: /^Ball/ }).click();
  await startCrocheting(other);
  await expect(otherObjects(page).filter({ hasText: 'Ball' })).toContainText(/\d of 1,009/);
  await expect(title(page)).toHaveText('Vase');
  expect(await names(page)).toEqual(['Cone', 'Ball']);
});

/** Shares of the pixels of a picture that are solid, and that are faint. */
const pixelsOf = (picture: Locator) =>
  picture.evaluate(async (image: HTMLImageElement) => {
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const count = { solid: 0, faint: 0, blue: 0 };
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (data[i + 3] < 200) count.faint++;
      else {
        count.solid++;
        if (data[i + 2] > data[i] + 60) count.blue++;
      }
    }
    const all = data.length / 4;
    return {
      solid: count.solid / all,
      faint: count.faint / all,
      blue: count.blue / all,
    };
  });

test('objects are shown in stitches, as far as they are made, and nothing moves for that', async ({
  page,
}) => {
  await startWith(page, 'Cone');
  await startWith(page, 'Ball');
  await toStart(page);
  // As long as nothing draws them, outlines stand in their places.
  await page.addInitScript(() => {
    const { postMessage } = Worker.prototype;
    const waiting: (() => void)[] = [];
    Worker.prototype.postMessage = function (...message: [unknown]) {
      waiting.push(() => postMessage.apply(this, message));
    };
    Object.assign(window, {
      letDraw: () => {
        Worker.prototype.postMessage = postMessage;
        for (const send of waiting.splice(0)) send();
      },
    });
  });
  await page.reload();
  const places = () =>
    page
      .locator('.picture, button, a, h2, strong')
      .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  await expect(page.locator('.picture svg')).toHaveCount(2);
  await expect(page.locator('.picture img')).toHaveCount(0);
  const before = await places();
  await page.evaluate(() => (window as unknown as { letDraw: () => void }).letDraw());
  await picturesDrawn(page);
  expect(await places()).toEqual(before);

  const ball = page.getByRole('main').locator('.picture img');
  const whole = await pixelsOf(ball);
  expect(whole.solid).toBeGreaterThan(0.7);
  expect(whole.blue).toBeGreaterThan(0.005);

  await goOn(page).click();
  await startCrocheting(page);
  await page.locator('.lines').getByRole('option').filter({ hasText: 'HDC' }).nth(8).click();
  await page.getByRole('button', { name: 'I am here' }).click();
  await toStart(page);
  await picturesDrawn(page);
  const begun = await pixelsOf(ball);
  expect(begun.solid).toBeLessThan(0.7 * whole.solid);
  expect(begun.solid + begun.faint).toBeCloseTo(whole.solid + whole.faint, 1);
});

test('the lines behind the large object are true to its width and its height', async ({ page }) => {
  await startWith(page, 'Round hat');
  await toStart(page);
  await picturesDrawn(page);
  const { width, height } = (await page.getByRole('main').locator('.picture').boundingBox())!;
  const between = await page
    .locator('.grid path')
    .first()
    .evaluate((path) => {
      const [a, b] = [...path.getAttribute('d')!.matchAll(/M([\d.]+) 0V/g)].map(([, x]) =>
        Number(x),
      );
      return b - a;
    });
  // It is 17 cm wide and 16.5 cm high.
  expect(height / width).toBeCloseTo(165 / 170, 2);
  // The lines are as many millimetres apart as is usual for a step.
  const mm = (170 * between) / width;
  expect(
    [1, 2, 5, 10, 20].some((step) => Math.abs(mm / step - 1) < 0.06),
    `${mm} mm`,
  ).toBe(true);
});

test('pictures that were replaced take no memory', async ({ page }) => {
  await page.addInitScript(() => {
    const kept = new Set<string>();
    Object.assign(window, { kept });
    const { createObjectURL, revokeObjectURL } = URL;
    URL.createObjectURL = (blob) => {
      const address = createObjectURL(blob);
      kept.add(address);
      return address;
    };
    URL.revokeObjectURL = (address) => {
      kept.delete(address);
      revokeObjectURL(address);
    };
  });
  await startWith(page, 'Cone');
  await toStart(page);
  await picturesDrawn(page);
  const kept = () => page.evaluate(() => (window as unknown as { kept: Set<string> }).kept.size);
  const before = await kept();
  for (const across of ['12', '14']) {
    await goOn(page).click();
    await settled(page);
    await choosePart(page, 'Side');
    await type(page, 'Across its end', across);
    await settled(page);
    await toStart(page);
    await picturesDrawn(page);
  }
  expect(await kept()).toBe(before);
});

test('a shape that cannot be crocheted is shown as it is drawn', async ({ page }) => {
  await startWithWalledHat(page);
  await choosePart(page, 'Brim');
  await type(page, 'Length', '1');
  await settled(page);
  await toStart(page);
  await expect(goOn(page)).toBeVisible();
  const picture = page.getByRole('main').locator('.picture');
  await expect(picture).not.toHaveAttribute('aria-busy', 'true');
  await expect(picture.locator('img')).toHaveCount(0);
  await expect(picture.locator('svg')).toBeVisible();
});

test('without 3D the objects are shown as they are drawn', async ({ page }) => {
  await page.route('**/picture-worker*.js', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('.picture svg')).toHaveCount(6);
  await shape(page, 'Cone').click();
  await settled(page);
});

test('of fifty objects every one can be reached', async ({ page }) => {
  await startWith(page, 'Cone');
  await toStart(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const opening = indexedDB.open('spiral-crochet');
        opening.onsuccess = () => {
          const change = opening.result.transaction('projects', 'readwrite');
          const store = change.objectStore('projects');
          const reading = store.getAll();
          reading.onsuccess = () => {
            const [cone] = reading.result;
            for (let i = 1; i < 50; i++) {
              const name = `Cone ${i} with a name that is too long for a line of the panel`;
              const design = { ...cone.design, name };
              store.put({ ...cone, id: `${i}`, design, editedAt: cone.editedAt - i });
            }
          };
          change.oncomplete = () => resolve();
          change.onerror = () => reject(change.error);
        };
      }),
  );
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('main .picture img')) return;
      observer.disconnect();
      const before = document.querySelectorAll('aside .picture img').length;
      Object.assign(window, { before });
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(otherObjects(page)).toHaveCount(49);
  // The large one does not wait for the others, except for one that is under way.
  const before = () => page.evaluate(() => (window as unknown as { before?: number }).before);
  await expect.poll(before).toBeLessThan(2);
  await expect(page.getByRole('link', { name: 'New object' })).toBeAttached();
  await otherObjects(page).last().scrollIntoViewIfNeeded();
  await expect(goOn(page)).toBeInViewport();
  await menuOf(page, 'Cone 49 with a name that is too long for a line of the panel').click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Delete' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await otherObjects(page).last().getByRole('link').click();
  await settled(page);
});
