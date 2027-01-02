import { expect, type Locator, type Page } from '@playwright/test';
import {
  choosePart,
  choosePoint,
  draw,
  field,
  goTo,
  pointAt,
  settled,
  startWith,
  startWithWalledHat,
  test,
  type,
} from './helpers.ts';

const panel = (page: Page) => page.locator('.part-panel');
const view = (page: Page, name: 'Front' | 'Side' | 'Above') =>
  page.getByRole('radio', { name, exact: true });
const title = (page: Page) => panel(page).getByRole('heading', { level: 2 });
const showAll = (page: Page) => page.getByRole('button', { name: 'Show all' });
const number = async (page: Page, label: string) => Number(await field(page, label).inputValue());

/** What can be set or done in the panel of what is chosen. */
const settings = (page: Page) =>
  panel(page).evaluate((element) =>
    [...element.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input, button')].map(
      (one) => one.labels?.[0]?.textContent ?? one.ariaLabel ?? one.textContent,
    ),
  );

test('a segment is set in the same way beside the object and on the drawing', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePart(page, 'Neck');
  const all = await settings(page);
  for (const name of ['Around its end', 'Length', 'Height', 'Oval', 'Extra fabric', 'Square']) {
    expect(all).toContain(name);
  }
  await draw(page);
  await expect(page.getByTestId('side-3')).toHaveAttribute('aria-pressed', 'true');
  expect(await settings(page)).toEqual(all);
});

test('a point is set apart from the segments beside it, which Design goes back to', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await draw(page);
  for (const [point, name] of [
    [1, 'Start'],
    [3, 'Belly to Neck'],
    [5, 'End'],
  ] as const) {
    const { x, y } = await pointAt(page, point);
    await page.mouse.click(x, y);
    await expect(title(page)).toHaveText(name);
    await expect(field(page, 'Around')).toBeVisible();
    for (const label of ['Length', 'Height', 'Around its end']) {
      await expect(field(page, label)).toHaveCount(0);
    }
    await expect(page.locator('.parts [aria-pressed="true"]')).toHaveCount(0);
  }
  await choosePoint(page, 3);
  const around = await number(page, 'Around');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(panel(page).getByLabel('Name of the part')).toHaveValue('Belly');
  expect(await number(page, 'Around its end')).toBe(around);
  await draw(page);
  await expect(page.getByTestId('side-2')).toHaveAttribute('aria-pressed', 'true');
});

test('length and height follow each other, and the one that was set last stays', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await choosePart(page, 'Neck');
  const before = await number(page, 'Height');
  await type(page, 'Length', '12');
  expect(await number(page, 'Height')).toBeGreaterThan(before);
  await type(page, 'Around its end', '20');
  await expect(field(page, 'Length')).toHaveValue('12');
  await type(page, 'Height', '7');
  const length = await number(page, 'Length');
  await type(page, 'Around its end', '8');
  await expect(field(page, 'Height')).toHaveValue('7');
  expect(await number(page, 'Length')).toBeGreaterThan(length);

  await page.getByRole('button', { name: 'Keep the length' }).click();
  await expect(field(page, 'Height')).toHaveValue('7');
  const kept = await field(page, 'Length').inputValue();
  await type(page, 'Around its end', '14');
  await expect(field(page, 'Length')).toHaveValue(kept);
  await expect(field(page, 'Height')).not.toHaveValue('7');
});

test('why something cannot be chosen is said once it is pointed at or pressed', async ({
  page,
}) => {
  await startWith(page, 'Round hat');
  await choosePart(page, 'Wall');
  const why = page.getByText('Needs two ends that differ in height and in size.');
  await expect(why).toBeHidden();
  const oval = page.getByRole('radio', { name: 'Oval', exact: true });
  await oval.hover({ force: true });
  await expect(why).toBeVisible();
  await page.mouse.move(5, 300);
  await expect(why).toBeHidden();
  await oval.click({ force: true });
  await expect(page.getByRole('radio', { name: 'Straight' })).toBeChecked();
  await page.mouse.move(5, 300);
  await expect(why).toBeVisible();

  await choosePoint(page, 2);
  const smoother = page.getByRole('radio', { name: 'Extra smooth' });
  const unfree = page.getByText('One of the two sides has to be free.');
  await expect(unfree).toBeHidden();
  await smoother.focus();
  await expect(unfree).toBeVisible();
  await expect(smoother).not.toBeChecked();
});

test('all about a segment is in view at once, also with a problem', async ({ page }) => {
  await startWithWalledHat(page);
  await choosePart(page, 'Brim');
  await page.getByRole('radio', { name: 'Round', exact: true }).check();
  await type(page, 'Length', '1.5');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    for (const isFlat of [false, true]) {
      if (isFlat) await draw(page);
      const hidden = await page
        .locator('.right, .part-panel')
        .evaluateAll((all) => all.map((one) => one.scrollHeight - one.clientHeight));
      expect(hidden, `${width} × ${height}`).toEqual([0, 0]);
      await expect(panel(page).getByRole('button', { name: 'Remove' })).toBeInViewport();
    }
    await page.getByRole('button', { name: 'Done' }).click();
  }
});

test('arrow keys move what is chosen in all three views', async ({ page }) => {
  await startWith(page, 'Vase');
  await choosePart(page, 'Neck');
  await page.getByRole('button', { name: 'Edit drawing' }).click();
  const around = () => number(page, 'Around its end');
  const before = await around();
  await page.keyboard.press('ArrowRight');
  await expect.poll(around).toBeCloseTo(before + 0.2 * Math.PI, 0);

  const { x, y } = await pointAt(page, 3);
  await page.mouse.click(x, y);
  for (const name of ['Side', 'Front'] as const) {
    await view(page, name).check({ force: true });
    const size = await number(page, 'Around');
    await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => number(page, 'Around')).toBeCloseTo(size + 2 * Math.PI, 0);
    await expect(view(page, name)).toBeChecked();
  }
  await view(page, 'Above').check({ force: true });
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowUp');
  await expect(field(page, 'To the right')).toHaveValue('1');
  await expect(field(page, 'To the back')).toHaveValue('0.1');
  await expect(view(page, 'Above')).toBeChecked();

  await field(page, 'To the right').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(field(page, 'To the right')).toHaveValue('1');
});

test('sizes are typed from above too, and every outline can be reached', async ({ page }) => {
  await startWith(page, 'Round hat');
  await draw(page);
  await view(page, 'Above').check();
  // The wall begins and ends with the same size.
  for (const [point, name] of [
    [3, 'End'],
    [2, 'Crown to Wall'],
  ] as const) {
    await page
      .locator('.tag.in-right')
      .nth(point - 1)
      .click();
    await page.keyboard.press('Escape');
    await expect(title(page)).toHaveText(name);
  }
  const outline = (await page.getByTestId('outline-3').locator('.line').boundingBox())!;
  const at = [outline.x + 1, outline.y + outline.height / 2] as const;
  await page.mouse.click(...at);
  const first = await title(page).textContent();
  await page.mouse.click(...at);
  await expect(title(page)).not.toHaveText(first!);

  const size = async (name: RegExp, value: string) => {
    await page.getByRole('button', { name }).click();
    await page.keyboard.type(value);
    await page.keyboard.press('Enter');
  };
  await page.getByTestId('outline-3').focus();
  await page.keyboard.press('Enter');
  const around = await field(page, 'Around').inputValue();
  await size(/^Width at the end/, '20');
  await expect(page.getByRole('button', { name: 'Width at the end of Wall, 20 cm' })).toBeVisible();
  await expect(field(page, 'Around')).toHaveValue(around);
  const aspect = await number(page, 'Width to depth');
  expect(aspect).toBeGreaterThan(1.2);
  await size(/^Around at the end of Wall/, '60');
  expect(await number(page, 'Width to depth')).toBe(aspect);
  await expect(page.getByRole('button', { name: /^Shifted/ })).toHaveCount(0);
  await type(page, 'To the right', '2');
  await size(/^Shifted to the right/, '3');
  await expect(field(page, 'To the right')).toHaveValue('3');
  await view(page, 'Front').check();
  await expect(page.getByRole('button', { name: /^Width at the end of Wall/ })).toBeVisible();
});

test('outlines snap to the middle and to each other', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  await view(page, 'Above').check();
  await page.getByTestId('outline-3').focus();
  await page.keyboard.press('Enter');
  const drag = async (by: number) => {
    const box = (await page.getByTestId('outline-3').locator('.line').boundingBox())!;
    // Away from the handles, which are at the right and at the back.
    const at = { x: box.x + 1, y: box.y + box.height / 2 };
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + by, at.y + 1, { steps: 6 });
    await page.mouse.up();
  };
  await drag(4);
  await expect(field(page, 'To the right')).toHaveValue('0');
  await drag(60);
  expect((await number(page, 'To the right')) % 0.5).toBeCloseTo(0, 5);
  expect(await number(page, 'To the right')).toBeGreaterThan(1);
  await expect(field(page, 'To the back')).toHaveValue('0');
});

test('a chosen line is pressed and dragged also where the lines to its handles lie on it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await startWith(page, 'Mushroom hat');
  await draw(page);
  await choosePart(page, 'Antenna');
  const line = page.getByTestId('side-1').locator('.line');
  const placeAt = (share: number) =>
    line.evaluate((element: SVGPathElement, along) => {
      const { x, y } = element.getPointAtLength(along * element.getTotalLength());
      const { left, top } = element.ownerSVGElement!.getBoundingClientRect();
      return { x: x + left, y: y + top };
    }, share);
  for (const share of [0.15, 0.2, 0.8, 0.85]) {
    const { x, y } = await placeAt(share);
    await page.mouse.click(x, y);
    await expect(title(page), `at ${share}`).toHaveText('Antenna');
    const plus = (await page.locator('.adding .plus').boundingBox())!;
    expect(Math.abs(plus.y + plus.height / 2 - y), `at ${share}`).toBeLessThan(15);
  }
  const { x, y } = await placeAt(0.8);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 5 });
  await page.mouse.up();
  await expect(title(page)).toHaveText('Antenna');
  await expect(showAll(page)).toHaveCount(0);
  await expect(field(page, 'Around its end')).not.toHaveValue('6.2');
});

test('an outline from above is chosen and dragged at once, and no other moves', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await draw(page);
  await view(page, 'Above').check();
  const outline = (index: number) => page.getByTestId(`outline-${index}`);
  const line = async (index: number) => (await outline(index).locator('.line').boundingBox())!;
  const [belly, end] = [await line(3), await line(5)];
  await page.mouse.move(belly.x + belly.width / 2, belly.y);
  await page.mouse.down();
  await page.mouse.move(belly.x + belly.width / 2 + 60, belly.y, { steps: 5 });
  await expect(title(page)).toHaveText('Belly to Neck');
  await page.mouse.up();
  expect(await number(page, 'To the right')).toBeGreaterThan(1);
  await expect(outline(3)).toBeFocused();
  expect((await line(5)).x).toBeCloseTo(end.x, 1);
  expect((await line(3)).x).toBeGreaterThan(belly.x + 40);
});

test('the keys leave alone what cannot be seen', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  await choosePoint(page, 3);
  const ground = (await page.locator('.drawing').boundingBox())!;
  const away = async () => {
    await page.mouse.move(ground.x + 60, ground.y + 200);
    await page.mouse.down();
    await page.mouse.move(ground.x + 60, ground.y + 200 + 2 * ground.height, { steps: 5 });
    await page.mouse.up();
    await expect(page.getByTestId('point-3')).not.toBeInViewport();
  };
  const around = await field(page, 'Around').inputValue();

  await away();
  await page.keyboard.press('Delete');
  await expect(title(page)).toHaveText('Belly to Neck');
  await expect(page.getByTestId('point-5')).toBeAttached();

  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('point-3')).toBeInViewport();
  await expect(field(page, 'Around')).not.toHaveValue(around);
});

test('what is chosen is removed by Delete in every view, and undo brings it back', async ({
  page,
}) => {
  await startWith(page, 'Vase');
  await draw(page);
  const parts = page.locator('.parts li');
  const removes = async () => {
    await page.keyboard.press('Delete');
    await expect(parts).toHaveCount(3);
    await page.keyboard.press('Control+z');
    await expect(parts).toHaveCount(4);
  };
  for (const name of ['Front', 'Side'] as const) {
    await view(page, name).check({ force: true });
    await choosePoint(page, 3);
    await removes();
    await choosePart(page, 'Neck');
    await removes();
    // These have no use of their own for the key.
    for (const control of [
      panel(page).getByRole('radio', { name: 'Straight' }),
      panel(page).getByRole('slider', { name: 'Extra fabric' }),
    ]) {
      await choosePart(page, 'Neck');
      await control.focus();
      await removes();
    }
    await page.getByTestId('side-1').focus();
    await page.keyboard.press('Enter');
    await removes();
  }
  await view(page, 'Above').check({ force: true });
  await page.getByRole('button', { name: /^Outline: Belly to Neck/ }).focus();
  await page.keyboard.press('Enter');
  await removes();
});

test('a point is removed in its panel like a part, unless there is only one', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  const parts = page.locator('.parts li');
  const remove = panel(page).getByRole('button', { name: 'Remove' });
  await choosePoint(page, 3);
  // What is typed has a use of its own for the key.
  await field(page, 'Around').press('Delete');
  await expect(parts).toHaveCount(4);
  await remove.click();
  await expect(parts).toHaveCount(3);
  await expect(title(page)).toHaveCount(0);
  await page.keyboard.press('Control+z');
  await expect(parts).toHaveCount(4);

  await startWith(page, 'Cone');
  await draw(page);
  for (const choose of [() => choosePoint(page, 2), () => choosePart(page, 'Side')]) {
    await choose();
    await expect(remove).toHaveAttribute('aria-disabled', 'true');
    await expect(remove).toHaveAccessibleDescription('It is the only part.');
    await page.keyboard.press('Delete');
    await remove.click({ force: true });
    await expect(parts).toHaveCount(1);
    await expect(remove).toBeVisible();
  }
});

test('the object fills the sheet however narrow that is, clear of its sizes', async ({ page }) => {
  const boxOf = async (part: Locator) => (await part.boundingBox())!;
  for (const [width, height, least] of [
    [1024, 768, 280],
    [768, 1024, 150],
    [740, 360, 110],
    [560, 900, 260],
    [320, 568, 80],
  ] as const) {
    await page.setViewportSize({ width, height });
    await startWith(page, 'Vase');
    await draw(page);
    for (const name of ['Front', 'Above'] as const) {
      await view(page, name).check();
      const object = page.locator('.drawing').locator(name === 'Front' ? '.body' : '.side .line');
      const boxes = await Promise.all((await object.all()).map(boxOf));
      const where = `${name} at ${width} × ${height}`;
      expect(Math.max(...boxes.map((box) => box.width)), where).toBeGreaterThan(least);

      const head = await boxOf(page.locator('.tag-head.in-right'));
      for (const tag of await page.locator('.drawing .tag.in-right').all()) {
        expect((await boxOf(tag)).y, where).toBeGreaterThanOrEqual(head.y + head.height);
      }
    }
  }
});

test('the way back to all of it is only there once it is needed', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  for (const name of ['Front', 'Above'] as const) {
    await view(page, name).check();
    await expect(showAll(page)).toHaveCount(0);
    await page.mouse.move(700, 500);
    await page.mouse.wheel(0, -400);
    await showAll(page).click();
    await expect(showAll(page)).toHaveCount(0);
  }
});

test('the drawing can be used while the object is still turning into it', async ({ page }) => {
  await page.clock.install();
  await startWith(page, 'Vase');
  await expect(page.locator('.turntable canvas')).toBeVisible();
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await page.getByRole('button', { name: 'Edit drawing' }).click();
  await page.clock.runFor(60);
  await expect(page.locator('.turntable canvas')).toBeVisible();
  const { x, y } = await pointAt(page, 3);
  await page.mouse.click(x, y);
  await expect(title(page)).toHaveText('Belly to Neck');
  await expect(page.locator('.turntable canvas')).toBeHidden();

  await page.clock.resume();
  await goTo(page, 'Crochet');
  await settled(page);
});

test('nothing turns where motion is not wanted', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await startWith(page, 'Vase');
  await expect(page.locator('.turntable canvas')).toBeVisible();
  await page.clock.pauseAt(Date.now() + 3_600_000);
  await page.getByRole('button', { name: 'Edit drawing' }).click();
  await expect(page.locator('.turntable canvas')).toBeHidden();
  await expect(page.locator('.drawing')).toHaveCSS('opacity', '1');
});
