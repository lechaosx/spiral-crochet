import { expect } from '@playwright/test';
import {
  choosePoint,
  compared,
  controls,
  draw,
  expectNothingUnderEdit,
  field,
  goTo,
  objectShown,
  placeBy,
  pointAt,
  settled,
  startWith,
  test,
  type,
} from './helpers.ts';

/** Without the stitches that the chosen one is worked into. */
const withoutLinks = (places: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(places)
      .filter(([name]) => !name.includes('.link'))
      .map(([name, place], i) => [name.replace(/ \d+$/, ` ${i}`), place]),
  );

test('no control moves while an object is changed', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  await choosePoint(page, 4);
  await settled(page);
  const before = await controls(page);
  const at = await pointAt(page, 4);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (const [x, y] of [
    [-30, 0],
    [60, 12],
    [90, -20],
  ]) {
    await page.mouse.move(at.x + x, at.y + y);
    expect(await controls(page)).toEqual(before);
  }
  await page.mouse.up();
  expect(await controls(page)).toEqual(before);
  await settled(page);
  expect(await controls(page)).toEqual(before);

  const curve = (kind: string) => page.locator('.panel').getByLabel(kind, { exact: true });
  await curve('Straight').scrollIntoViewIfNeeded();
  const scrolled = await controls(page);
  for (const kind of ['Straight', 'Round', 'Free']) {
    await curve(kind).check();
    await settled(page);
    expect(await controls(page), kind).toEqual(scrolled);
  }
});

test('no control moves when a value is refused', async ({ page }) => {
  await startWith(page, 'Vase');
  await draw(page);
  const refuse = async (labels: readonly string[]) => {
    for (const label of labels) {
      const input = field(page, label);
      await input.scrollIntoViewIfNeeded();
      const before = await controls(page);
      for (const value of ['abc', '99999', '-99999']) {
        await type(page, label, value);
        await expect(page.getByRole('alert')).toBeVisible();
        expect(await controls(page), `${label}: ${value}`).toEqual(before);
      }
      await input.press('Escape');
    }
  };
  await page.getByRole('button', { name: /^Neck/ }).first().click();
  for (const title of ['Extra fabric', 'Outline', 'Sideways shift', 'Direction of the curve']) {
    await page.locator('summary', { hasText: title }).click();
  }
  await refuse([
    ...['Around', 'Across', 'In height', 'More stitches than lie flat', 'Width to depth'],
    ...['Square', 'Lobes', 'To the right', 'To the back', 'Direction before', 'Pull before'],
  ]);
  await page.locator('.yarn').click();
  await refuse(['Hook', 'Width of 10 stitches']);
  await page.locator('.row.whole').click();
  await refuse(['Spread of increases']);
});

test('only a panel of another kind starts at its top', async ({ page }) => {
  await startWith(page, 'Vase');
  const panel = page.locator('.panel');
  const top = () => panel.evaluate((element) => element.scrollTop);
  const row = (name: string) => page.locator('.parts').getByRole('button', { name });
  await row('Neck').click();
  await panel.evaluate((element) => element.scrollTo(0, 200));
  await row('Belly').click();
  expect(await top()).toBe(200);
  await page.locator('.yarn').click();
  expect(await top()).toBe(0);
  await panel.evaluate((element) => element.scrollTo(0, 100));
  await row('Belly').click();
  expect(await top()).toBe(0);
});

test('a reload leads back to the drawing or to the object', async ({ page }) => {
  await startWith(page, 'Cone');
  const edit = page.getByRole('button', { name: 'Edit drawing' });
  await draw(page);
  await page.reload();
  const done = page.getByRole('button', { name: 'Done' });
  await done.click();
  await expect(edit).toBeVisible();
  await page.reload();
  await expect(edit).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'New object' })).toBeVisible();
});

test('a second click on a button never meets another one', async ({ page }) => {
  const parts = page.locator('.parts li');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await startWith(page, 'Vase');
    await page.getByRole('button', { name: 'Add a part at the end' }).dblclick();
    await expect(field(page, 'Name of the part')).toHaveValue('Part 5');
    await expect(parts).toHaveCount(6);
    await expect(page.getByRole('button', { name: 'Edit drawing' })).toBeVisible();
    await page.keyboard.press('Control+z');

    // These two go on with what is there after the first click.
    await page
      .getByRole('button', { name: /^Belly/ })
      .first()
      .click();
    await page.locator('summary', { hasText: 'Direction of the curve' }).click();
    for (const split of await page.getByRole('button', { name: /^Split .*in two$/ }).all()) {
      if (!(await split.isVisible())) continue;
      await split.dblclick();
      await expect(parts).toHaveCount(7);
      await page.keyboard.press('Control+z');
      await page.keyboard.press('Control+z');
      await expect(parts).toHaveCount(5);
    }
    await page.getByRole('button', { name: 'Remove' }).dblclick();
    await expect(parts).toHaveCount(4);
    await settled(page);
    await page.keyboard.press('Control+z');
    await expect(parts).toHaveCount(5);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  }
});

test('no control moves in the stage for stitches', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Stitches');
  await settled(page);
  await type(page, 'Stitch', '700');
  const before = await controls(page);
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const show = (name: string) => page.getByRole('radio', { name, exact: true }).check();
  const line = page.getByRole('slider', { name: 'Follow the spiral' });
  const steps: Record<string, () => Promise<void>> = {
    'the next stitch': () => press('Next stitch'),
    'a stitch once around': () => line.press('ArrowUp'),
    'an increase or decrease': () => press('Next increase or decrease'),
    'the magic ring': () => line.press('Home'),
    'the last stitch': () => line.press('End'),
    'off the shape': () => show('Off the shape'),
    stitches: () => show('Stitches'),
    'the spiral': () => press('Spiral'),
    'up to here': () => press('Up to here'),
    'even rounds': () => placeBy(page, 'Even rounds'),
    'stitch by stitch': () => placeBy(page, 'Stitch by stitch'),
    'a refused number': () => type(page, 'Stitch', '99999'),
  };
  for (const [what, step] of Object.entries(steps)) {
    await step();
    const now = await controls(page);
    // What it is worked into are one or two buttons in a line of text, or none.
    expect(withoutLinks(now), what).toEqual(withoutLinks(before));
  }
  await page.getByRole('button', { name: 'Cut open' }).click();
  await expect(page.getByRole('region', { name: 'Cut' })).toBeVisible();
  const open = await controls(page);
  expect(Object.values(open)).toEqual(expect.arrayContaining(Object.values(withoutLinks(before))));
  await page.getByRole('radio', { name: 'Across' }).check();
  expect(withoutLinks(await controls(page))).toEqual(withoutLinks(open));
});

test('comparing the two ways moves nothing, whichever is chosen', async ({ page }) => {
  await startWith(page, 'Ball');
  await goTo(page, 'Stitches');
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [600, 440],
  ]) {
    await page.setViewportSize({ width, height });
    await placeBy(page, 'Stitch by stitch');
    const table = page.getByRole('table', { name: 'The two ways compared' });
    const [before, numbers] = [await controls(page), await table.textContent()];
    const { height: high } = (await table.boundingBox())!;
    await page.getByRole('radio', { name: 'Even rounds' }).dblclick();
    await settled(page);
    await compared(page);
    // The way to the stitch that is furthest off stands in a sentence.
    expect(withoutLinks(await controls(page))).toEqual(withoutLinks(before));
    expect(await table.textContent()).toBe(numbers);
    expect((await table.boundingBox())!.height).toBe(high);
  }
});

test('rounds are asked for beside the way to place increases, and never come by themselves', async ({
  page,
}) => {
  await startWith(page, 'Cone');
  await goTo(page, 'Stitches');
  const split = page.getByRole('checkbox', { name: 'Split by round' });
  const beside = page.getByRole('checkbox', { name: 'Split the pattern by round' });
  const right = page.getByRole('complementary', { name: 'The chosen stitch' });
  const verdict = right.locator('.methods .hint');
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await placeBy(page, 'Even rounds');
    await expect(split).not.toBeChecked();
    await expect(verdict).toContainText('stitch by stitch takes fewer steps');
    const places = () =>
      right
        .locator('h3, table, input, button')
        .evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
    const before = await places();
    await beside.check();
    await expect(split).toBeChecked();
    await expect(verdict).toContainText('Split by round');
    expect(await places()).toEqual(before);
    await split.uncheck();
    await expect(beside).not.toBeChecked();
    expect(await places()).toEqual(before);
  }
});

test('it is said if the two ways could not be compared', async ({ page }) => {
  await page.route('**/*compare-worker*', (route) => route.abort());
  await startWith(page, 'Ball');
  await goTo(page, 'Stitches');
  await expect(page.locator('.methods').getByRole('alert')).toContainText('could not be compared');
});

test('a second click in the stage for stitches meets nothing else', async ({ page }) => {
  await startWith(page, 'Vase');
  await goTo(page, 'Stitches');
  await settled(page);
  const stitch = field(page, 'Stitch');
  const cut = page.getByRole('button', { name: 'Cut open' });
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [844, 390],
    [600, 440],
  ]) {
    await page.setViewportSize({ width, height });
    await type(page, 'Stitch', '700');
    await page.getByRole('button', { name: 'Choose no stitch' }).dblclick();
    await expect(stitch).toHaveValue('');
    await page.getByRole('button', { name: 'Show it' }).dblclick();
    await expect(stitch).not.toHaveValue('');
    const furthest = await stitch.inputValue();
    await page.getByRole('button', { name: 'Choose no stitch' }).click();
    await page.getByRole('button', { name: 'Show it' }).click();
    await expect(stitch).toHaveValue(furthest);
    await cut.dblclick();
    await expect(cut).toHaveAttribute('aria-pressed', 'false');
    await cut.click();
    await expect(stitch).toHaveValue(furthest);
    await cut.click();
  }
});

test('a second click on the way into the drawing changes nothing', async ({ page }) => {
  await startWith(page, 'Basket');
  await objectShown(page);
  // Seen from above is what the drawing opens with from now on.
  await draw(page);
  await page.getByRole('radio', { name: 'Above' }).check();
  await page.getByRole('button', { name: 'Done' }).click();
  await expectNothingUnderEdit(page, [
    [1440, 900],
    [1280, 720],
    [1180, 820],
    [1024, 768],
    [940, 700],
  ]);
});

test('panels keep their places whatever is chosen, wrong or seen', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const frame = () =>
    page.locator('.top, .left, .right, .bottom, .mode-bar, .mat, .findings').evaluateAll((all) =>
      all.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return `${element.className.split(' ')[0]} ${[x, y, width, height].join(' ')}`;
      }),
    );
  const before = await frame();
  await draw(page);
  expect(await frame()).toEqual(before);
  await choosePoint(page, 6);
  const parts = await controls(page, '.panel');
  await choosePoint(page, 3);
  expect(Object.values(await controls(page, '.panel'))).toEqual(Object.values(parts));
  await page.getByTestId('side-4').focus();
  expect(Object.values(await controls(page, '.panel'))).toEqual(Object.values(parts));
  await choosePoint(page, 6);
  await type(page, 'Along the fabric', '1.5');
  await expect(page.locator('.findings')).toContainText('Not enough fabric');
  expect(await controls(page, '.panel')).toEqual(parts);
  expect(await frame()).toEqual(before);
  await page.getByRole('button', { name: 'Done' }).click();
  await goTo(page, 'Stitches');
  const middle = (all: string[]) => all.filter((one) => !one.startsWith('findings'));
  expect(middle(await frame())).toEqual(middle(before));
});

test('only Done leaves the drawing, and nothing in it turns the object', async ({ page }) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  const object = page.getByRole('application');
  await object.press('ArrowRight');
  await object.press('ArrowUp');
  // The focus shows on the object as well.
  await page.getByRole('button', { name: 'Edit drawing' }).focus();
  const picture = () => object.screenshot();
  let turned = await picture();
  await expect(async () => {
    const next = await picture();
    const isStill = next.equals(turned);
    turned = next;
    expect(isStill).toBe(true);
  }).toPass();

  await draw(page);
  const done = page.getByRole('button', { name: 'Done' });
  const mat = await page.locator('.drawing > svg').boundingBox();
  if (mat === null) throw new Error('The drawing is not in view');
  const before = await pointAt(page, 2);
  await page.mouse.move(mat.x + 200, mat.y + 40);
  await page.mouse.down();
  await page.mouse.move(mat.x + 230, mat.y + 90, { steps: 4 });
  await page.mouse.up();
  const after = await pointAt(page, 2);
  expect(after.x - before.x).toBeCloseTo(30, 0);
  expect(after.y - before.y).toBeCloseTo(50, 0);

  await page.mouse.dblclick(mat.x + 40, mat.y + 60);
  await page.mouse.move(mat.x + 200, mat.y + 200);
  await page.mouse.wheel(0, -300);
  for (const key of ['Escape', 'Enter', 'Escape', '0', '+', 'ArrowLeft', 'Shift+ArrowLeft']) {
    await page.keyboard.press(key);
  }
  await page.getByTestId('point-3').focus();
  for (const key of ['Escape', 'Escape']) await page.keyboard.press(key);
  await page.getByRole('radio', { name: 'Side', exact: true }).first().check();
  await page.getByRole('radio', { name: 'Above' }).check();
  await page.getByRole('radio', { name: 'Front' }).check();
  await goTo(page, 'Stitches');
  await goTo(page, 'Shape');
  await expect(done).toBeVisible();
  await expect(object).toBeHidden();
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();

  await done.click();
  await page.mouse.move(0, 0);
  await expect(object).toBeVisible();
  await expect.poll(async () => (await picture()).equals(turned)).toBe(true);
});

test('a click on the object chooses a part, and a double click draws it', async ({ page }) => {
  await startWith(page, 'Vase');
  await objectShown(page);
  await expect(page.getByRole('heading', { name: 'Whole object' })).toBeVisible();
  const canvas = page.getByRole('application').locator('canvas');
  await expect(async () => {
    await page.getByRole('application').hover();
    await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 1000 });
  }).toPass();
  await expect(async () => {
    await page.getByRole('application').click();
    await expect(field(page, 'Name of the part')).toBeVisible({ timeout: 1000 });
  }).toPass();
  const name = await field(page, 'Name of the part').inputValue();
  await page.getByRole('application').dblclick();
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible();
  await expect(field(page, 'Name of the part')).toHaveValue(name);
  await expect(page.locator('.side.chosen')).toHaveCount(1);
});

test('the line along the bottom shows the parts and chooses them', async ({ page }) => {
  await startWith(page, 'Mushroom hat');
  const line = page.locator('.line');
  await line.getByRole('button', { name: /^Brim/ }).click();
  await expect(field(page, 'Name of the part')).toHaveValue('Brim');
  await expect(line.getByRole('button', { name: /^Brim/ })).toHaveAttribute('aria-pressed', 'true');
  await goTo(page, 'Stitches');
  await expect(line.getByRole('button')).toHaveCount(0);
  await type(page, 'Stitch', '1000');
  await expect(line.locator('.here')).toBeAttached();
});

test('colours follow the choice and not only the system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await startWith(page, 'Cone');
  const ground = () =>
    page.locator('.top').evaluate((element) => getComputedStyle(element).backgroundColor);
  const light = await ground();
  await page.getByRole('button', { name: 'Dark colours' }).click();
  expect(await ground()).not.toBe(light);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Light colours' })).toBeVisible();
  expect(await ground()).not.toBe(light);
});
